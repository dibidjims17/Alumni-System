using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using MyApp.Application.Interfaces;
using MyApp.Domain.Entities;
using MyApp.Shared.DTOs;

namespace MyApp.Application.Services
{
    public class AuthService : IAuthService
    {
        private readonly IStudentRepository _studentRepository;
        private readonly IActivityLogRepository _activityLogRepository;
        private readonly ITracerRepository _tracerRepository;
        private readonly IConfiguration _configuration;
        private readonly IEmailService _emailService;
        private readonly INotificationService _notificationService;
        private readonly GoogleTokenValidator _googleValidator;

        public AuthService(
            IStudentRepository studentRepository,
            IActivityLogRepository activityLogRepository,
            ITracerRepository tracerRepository,
            IConfiguration configuration,
            IEmailService emailService,
            INotificationService notificationService,
            GoogleTokenValidator googleValidator)
        {
            _studentRepository = studentRepository;
            _activityLogRepository = activityLogRepository;
            _tracerRepository = tracerRepository;
            _configuration = configuration;
            _emailService = emailService;
            _notificationService = notificationService;
            _googleValidator = googleValidator;
        }

        public async Task<LoginResponse?> LoginAsync(LoginRequest request, string ipAddress)
        {
            // 1. Find student by student number or email
            var student = await _studentRepository.GetByStudentNumberAsync(request.Identifier)
                ?? await _studentRepository.GetByEmailAsync(request.Identifier);
            if (student == null || !student.IsActive)
                return null;

            // 2. Verify password (a corrupt hash must fail closed, not 500)
            bool passwordOk;
            try
            {
                passwordOk = BCrypt.Net.BCrypt.Verify(request.Password, student.PasswordHash);
            }
            catch
            {
                return null;
            }
            if (!passwordOk)
                return null;

            // Temporary passwords die after their window — the holder must go
            // through Forgot Password instead. Signalled explicitly (not a
            // generic null) so the client can explain why.
            if (student.MustChangePassword
                && student.TemporaryPasswordExpiry != null
                && student.TemporaryPasswordExpiry < DateTime.UtcNow)
            {
                return new LoginResponse { TemporaryPasswordExpired = true };
            }

            // First login by any method claims the account. (When Google
            // sign-in lands, its success path must stamp ActivatedAt too —
            // Google email ownership is the claim proof on that path.)
            if (student.ActivatedAt == null)
            {
                student.ActivatedAt = DateTime.UtcNow;
                await _studentRepository.UpdateAsync(student);
            }

            // 3. Log the activity
            await _activityLogRepository.LogStudentAsync(student.Id, "LOGIN", "Alumni user logged in", ipAddress);

            // Settled accounts only: temp-password holders go straight to
            // the forced-change screen, where a nudge would be noise.
            if (!student.MustChangePassword
                && student.SchoolYear.Trim().Equals("Graduate", StringComparison.OrdinalIgnoreCase))
            {
                await _notificationService.MaybeNudgeResumeAsync(student.Id);
            }

            // 4. Generate JWT token
            var token = GenerateToken(student);

            return new LoginResponse
            {
                Id = student.Id,
                Token = token,
                FullName = student.FullName,
                StudentNumber = student.StudentNumber,
                Program = student.Program,
                SchoolYear = student.SchoolYear,
                MustChangePassword = student.MustChangePassword,
                TracerCompleted = await IsTracerDoneAsync(student)
            };
        }

        // Trial build: silent per-browser guest sessions. One localStorage
        // UUID per browser maps to one guest row, so every submission stays
        // attributable to a distinct tester ("guest-a3f2" etc.) without any
        // login UI. Idempotent: same device always returns the same account.
        // Guests bypass the tracer gate and password flows by construction —
        // they are flagged IsGuest, never claimed, and hold an unusable
        // random password, so they can only ever enter through here.
        public async Task<(bool Success, string Message, LoginResponse? Response)> GuestLoginAsync(GuestLoginRequest request, string ipAddress)
        {
            var deviceId = request.DeviceId?.Trim() ?? string.Empty;
            if (deviceId.Length is < 8 or > 64)
                return (false, "Invalid device id.", null);
            foreach (var c in deviceId)
            {
                if (!char.IsAsciiLetterOrDigit(c) && c != '-')
                    return (false, "Invalid device id.", null);
            }

            // Stable short label derived from the device id, e.g. guest-3f9a2c1d.
            var suffix = Convert.ToHexString(
                System.Security.Cryptography.SHA256.HashData(
                    System.Text.Encoding.UTF8.GetBytes(deviceId)))[..8].ToLowerInvariant();
            var studentNumber = $"guest-{suffix}";

            var student = await _studentRepository.GetByStudentNumberAsync(studentNumber);
            if (student == null)
            {
                student = new Student
                {
                    StudentNumber = studentNumber,
                    FullName = $"Guest {suffix[..4].ToUpperInvariant()}",
                    Email = $"{studentNumber}@trial.local",
                    Program = "Bachelor of Science in Information Technology",
                    // Graduates are the respondents; the tracer gate itself is
                    // bypassed via TracerCompleted below, and directory
                    // visibility is switched off so guests never appear in the
                    // alumni directory.
                    SchoolYear = "Graduate",
                    // Unusable random secret: guests can never password-login,
                    // and no temp-password flow can ever target them.
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(
                        Guid.NewGuid().ToString("N")),
                    IsActive = true,
                    MustChangePassword = false,
                    ShowInDirectory = false,
                    ActivatedAt = DateTime.UtcNow,
                    IsGuest = true
                };
                await _studentRepository.CreateAsync(student);
                await _activityLogRepository.LogStudentAsync(student.Id, "GUEST_REGISTER", "Trial guest account created", ipAddress);
            }
            else if (!student.IsGuest)
            {
                // Hash collision with a real alumni number is astronomically
                // unlikely, but never let the anonymous endpoint hand out a
                // token for a non-guest account.
                return (false, "Guest sign-in unavailable.", null);
            }
            else if (!student.IsActive)
            {
                return (false, "This trial session was ended by an administrator.", null);
            }

            await _activityLogRepository.LogStudentAsync(student.Id, "GUEST_LOGIN", "Trial guest session started", ipAddress);

            var token = GenerateToken(student);
            return (true, "OK", new LoginResponse
            {
                Id = student.Id,
                Token = token,
                FullName = student.FullName,
                StudentNumber = student.StudentNumber,
                Program = student.Program,
                SchoolYear = student.SchoolYear,
                MustChangePassword = false,
                // Guests skip the tracer pre-screening gate: the trial is
                // about resume/career data gathering, not the questionnaire.
                TracerCompleted = true,
                IsGuest = true
            });
        }

        public async Task<(bool Success, string Message, LoginResponse? Response)> LoginWithGoogleAsync(string idToken, string ipAddress)
        {
            var validated = await _googleValidator.ValidateAsync(idToken);
            if (validated == null)
                return (false, "Google sign-in failed. Please try again.", null);

            // Never auto-create: the Google email must match an existing record.
            var student = await _studentRepository.GetByEmailAsync(validated.Email);
            if (student == null)
                return (false, "No account found for this Google email. Contact the admin to correct your email.", null);
            if (!student.IsActive)
                return (false, "Account is deactivated. Contact the admin.", null);

            // Google email ownership (verified by Google) claims the account:
            // first Google login stamps ActivatedAt. Do NOT auto-clear
            // MustChangePassword for new accounts — let the forced password
            // change flow handle it so the user sets a real password without
            // needing a current password they never set. Only clear temp state
            // for accounts that were already claimed.
            bool wasAlreadyActivated = student.ActivatedAt != null;
            bool changed = false;

            if (student.ActivatedAt == null)
            {
                student.ActivatedAt = DateTime.UtcNow;
                changed = true;
            }

            if (wasAlreadyActivated && student.MustChangePassword)
            {
                student.MustChangePassword = false;
                student.TemporaryPasswordExpiry = null;
                changed = true;
            }

            if (changed)
                await _studentRepository.UpdateAsync(student);

            await _activityLogRepository.LogStudentAsync(student.Id, "LOGIN_GOOGLE", "Alumni user logged in with Google", ipAddress);

            if (student.SchoolYear.Trim().Equals("Graduate", StringComparison.OrdinalIgnoreCase))
            {
                await _notificationService.MaybeNudgeResumeAsync(student.Id);
            }

            var token = GenerateToken(student);
            return (true, "OK", new LoginResponse
            {
                Id = student.Id,
                Token = token,
                FullName = student.FullName,
                StudentNumber = student.StudentNumber,
                Program = student.Program,
                SchoolYear = student.SchoolYear,
                MustChangePassword = student.MustChangePassword,
                TracerCompleted = await IsTracerDoneAsync(student)
            });
        }

        // Tracer Study pre-screening gate: only graduates are respondents,
        // so current students always pass; graduates pass once their
        // questionnaire is submitted.
        private async Task<bool> IsTracerDoneAsync(Student student)
        {
            bool isGraduate = student.SchoolYear.Trim()
                .Equals("Graduate", StringComparison.OrdinalIgnoreCase);
            return !isGraduate || await _tracerRepository.IsSubmittedAsync(student.Id);
        }

        private string GenerateToken(MyApp.Domain.Entities.Student student)
        {
            var jwtKey = _configuration["Jwt:Key"]!;
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(ClaimTypes.NameIdentifier, student.Id.ToString()),
                new Claim(ClaimTypes.Name, student.StudentNumber),
                new Claim(ClaimTypes.Role, "Student"),
                new Claim("SchoolYear", student.SchoolYear)
            };

            var token = new JwtSecurityToken(
                issuer: _configuration["Jwt:Issuer"],
                audience: _configuration["Jwt:Audience"],
                claims: claims,
                expires: DateTime.UtcNow.AddDays(7),
                signingCredentials: creds
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        public async Task<(bool Success, string Message)> ChangePasswordAsync(int studentId, ChangePasswordRequest request, string ipAddress)
        {
            try
            {
                // 1. Find student
                var student = await _studentRepository.GetByIdAsync(studentId);
                if (student == null || !student.IsActive)
                    return (false, "Account not found.");

                // 2. Verify current password — skipped in forced-change mode
                // (the user just proved identity with the temporary password
                // at login, seconds ago).
                bool forcedMode = student.MustChangePassword;
                if (!forcedMode)
                {
                    if (string.IsNullOrWhiteSpace(request.CurrentPassword))
                        return (false, "Current password is incorrect.");
                    bool currentOk;
                    try
                    {
                        currentOk = BCrypt.Net.BCrypt.Verify(request.CurrentPassword, student.PasswordHash);
                    }
                    catch
                    {
                        return (false, "Current password is incorrect.");
                    }
                    if (!currentOk)
                        return (false, "Current password is incorrect.");
                }

                // 3. Validate the replacement (mirrors the client checklist rules)
                var (ruleOk, ruleMessage) = MyApp.Shared.PasswordRules.Check(
                    request.NewPassword, forcedMode ? null : request.CurrentPassword);
                if (!ruleOk)
                    return (false, ruleMessage);

                // 4. Hash and set new password
                student.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
                student.MustChangePassword = false;
                student.TemporaryPasswordExpiry = null;

                await _studentRepository.UpdateAsync(student);

                // 5. Log the activity
                await _activityLogRepository.LogStudentAsync(studentId, "CHANGE_PASSWORD", "Alumni user changed password", ipAddress);

                return (true, "Password changed successfully.");
            }
            catch (Exception ex)
            {
                return (false, $"Server error: {ex.Message}");
            }
        }

        public async Task ForgotPasswordAsync(ForgotPasswordRequest request)
        {
            var identifier = request.Identifier.Trim();
            var student = await _studentRepository.GetByStudentNumberAsync(identifier)
                ?? await _studentRepository.GetByEmailAsync(identifier);

            // Always behave the same whether or not the identifier matched a real
            // alumni account, preventing account enumeration through the response.
            if (student == null || !student.IsActive)
                return;

            var code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
            student.PasswordResetCode = HashResetCode(code);
            student.PasswordResetCodeExpiry = DateTime.UtcNow.AddMinutes(15);
            await _studentRepository.UpdateAsync(student);

            var (plain, html) = MyApp.Shared.EmailTemplates.ResetCode(code, forAdmin: false);
            await _emailService.SendEmailAsync(student.Email, "Password Reset Code", plain, html);
        }

        public async Task<(bool Success, string Message)> ResetPasswordAsync(ResetPasswordRequest request)
        {
            var identifier = request.Identifier.Trim();
            var student = await _studentRepository.GetByStudentNumberAsync(identifier)
                ?? await _studentRepository.GetByEmailAsync(identifier);
            if (student == null || !student.IsActive)
                return (false, "Invalid or expired reset code.");

            if (student.PasswordResetCode == null
                || string.IsNullOrWhiteSpace(request.Code)
                || !VerifyResetCode(request.Code, student.PasswordResetCode))
                return (false, "Invalid or expired reset code.");

            if (student.PasswordResetCodeExpiry == null || student.PasswordResetCodeExpiry < DateTime.UtcNow)
                return (false, "Invalid or expired reset code.");

            var (ruleOk, ruleMessage) = MyApp.Shared.PasswordRules.Check(request.NewPassword);
            if (!ruleOk)
                return (false, ruleMessage);

            student.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
            student.MustChangePassword = false;
            student.PasswordResetCode = null;
            student.PasswordResetCodeExpiry = null;
            student.TemporaryPasswordExpiry = null;
            await _studentRepository.UpdateAsync(student);

            return (true, "Password reset successfully.");
        }

        // Only the SHA-256 hash of the code is stored, so a database leak never
        // exposes usable reset codes.
        private static string HashResetCode(string code)
        {
            var hash = SHA256.HashData(Encoding.UTF8.GetBytes(code));
            return Convert.ToHexString(hash);
        }

        private static bool VerifyResetCode(string code, string storedHash)
        {
            var candidate = HashResetCode(code);
            return CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(candidate),
                Encoding.UTF8.GetBytes(storedHash));
        }
    }
}