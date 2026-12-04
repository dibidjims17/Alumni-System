namespace MyApp.Domain.Entities
{
    public class Student
    {
        public int Id { get; set; }
        public string StudentNumber { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Program { get; set; } = string.Empty;
        public string SchoolYear { get; set; } = string.Empty; // "1","2","3","4","Graduate"
        public string PasswordHash { get; set; } = string.Empty;
        public bool IsActive { get; set; } = true;
        public bool MustChangePassword { get; set; } = true;
        public bool ShowInDirectory { get; set; } = true; // alumni opted into the private directory
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public string? PasswordResetCode { get; set; }
        public DateTime? PasswordResetCodeExpiry { get; set; }
        public DateTime? TemporaryPasswordExpiry { get; set; }
        // First successful login by ANY method (password today, Google
        // sign-in when it lands). Null = account never claimed.
        public DateTime? ActivatedAt { get; set; }
        // Trial build only: an auto-provisioned per-browser guest created by
        // POST /api/Auth/guest for data gathering. Guests are never real
        // alumni records — admins can filter on this flag and purge them all
        // after the trials without touching genuine accounts.
        public bool IsGuest { get; set; }
    }
}