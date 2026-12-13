using MyApp.Application.Interfaces;
using MyApp.Domain.Entities;
using MyApp.Shared.DTOs;

namespace MyApp.Application.Services
{
    public class NotificationService : INotificationService
    {
        public const int CareerReminderCooldownDays = 7;

        private readonly INotificationRepository _notificationRepository;
        private readonly IEmailService _emailService;
        private readonly IStudentRepository _studentRepository;
        private readonly IPushTokenRepository _pushTokenRepository;
        private readonly IPushService _pushService;
        private readonly IResumeRepository _resumeRepository;

        public NotificationService(
            INotificationRepository notificationRepository,
            IEmailService emailService,
            IStudentRepository studentRepository,
            IPushTokenRepository pushTokenRepository,
            IPushService pushService,
            IResumeRepository resumeRepository)
        {
            _notificationRepository = notificationRepository;
            _emailService = emailService;
            _studentRepository = studentRepository;
            _pushTokenRepository = pushTokenRepository;
            _pushService = pushService;
            _resumeRepository = resumeRepository;
        }

        public async Task<List<NotificationDto>> GetMyNotificationsAsync(int studentId)
        {
            var notifications = await _notificationRepository.GetByStudentIdAsync(studentId);

            return notifications.Select(n => new NotificationDto
            {
                Id = n.Id,
                Title = n.Title,
                Message = n.Message,
                Type = n.Type,
                RelatedId = n.RelatedId,
                IsRead = n.IsRead,
                CreatedAt = n.CreatedAt
            }).ToList();
        }

        public async Task<int> GetUnreadCountAsync(int studentId)
        {
            return await _notificationRepository.GetUnreadCountAsync(studentId);
        }

        public async Task<bool> MarkAsReadAsync(int notificationId, int studentId)
        {
            var notification = await _notificationRepository.GetByIdAsync(notificationId);
            if (notification == null || notification.StudentId != studentId) return false;

            await _notificationRepository.MarkAsReadAsync(notification);
            return true;
        }

        public async Task MarkAllAsReadAsync(int studentId)
        {
            await _notificationRepository.MarkAllAsReadAsync(studentId);
        }

        // Admin-triggered career reminder. An unread reminder or one sent in
        // the last seven days suppresses repeats so the feature cannot become
        // a spam button. Push is best-effort; the in-app notification remains.
        public async Task<(bool Sent, string Message)> NotifyCareerReminderAsync(
            int studentId,
            bool needsResubmission)
        {
            var type = needsResubmission ? "CAREER_RESUBMIT_REMINDER" : "CAREER_REMINDER";
            var existing = await _notificationRepository.GetLatestByTypeAsync(studentId, type);
            if (existing != null &&
                (!existing.IsRead || existing.CreatedAt > DateTime.UtcNow.AddDays(-CareerReminderCooldownDays)))
            {
                return (false, "A career reminder is already unread or was sent within the last 7 days.");
            }

            var notification = new Notification
            {
                StudentId = studentId,
                Title = needsResubmission
                    ? "Your career proof needs an update"
                    : "Please report your career status",
                Message = needsResubmission
                    ? "Open Career to review the Alumni Office note, correct your details, and resubmit your proof."
                    : "Open Career to report your current employment status and upload your proof of occupation.",
                Type = type,
                CreatedAt = DateTime.UtcNow
            };

            await _notificationRepository.CreateAsync(notification);

            var tokens = await _pushTokenRepository.GetTokensByStudentIdAsync(studentId);
            await _pushService.SendAsync(
                tokens,
                notification.Title,
                notification.Message,
                notification.Type,
                null);

            return (true, "Career reminder sent by in-app notification and device push when available.");
        }

        // Admin reviewed a career proof: the graduate learns the outcome and
        // the admin's note (in-app + push; mirrors NotifySuggestionReviewedAsync).
        public async Task NotifyCareerReviewAsync(int studentId, bool approved, string? note, int recordId)
        {
            var message = approved
                ? "Your career proof has been reviewed and approved."
                : $"Your career proof was not approved{(string.IsNullOrWhiteSpace(note) ? "." : $": {note}")}";

            var notification = new Notification
            {
                StudentId = studentId,
                Title = approved ? "Career Proof Approved" : "Career Proof Needs Attention",
                Message = message,
                Type = "CAREER_REVIEW",
                RelatedId = recordId,
                CreatedAt = DateTime.UtcNow
            };
            await _notificationRepository.CreateAsync(notification);

            var tokens = await _pushTokenRepository.GetTokensByStudentIdAsync(studentId);
            await _pushService.SendAsync(tokens, notification.Title, notification.Message,
                notification.Type, notification.RelatedId);
        }

        // Cooldown lookup shared by the Careers screen: which graduates have
        // an active career reminder (unread or sent within the cooldown), so
        // the admin UI can disable the remind buttons before the API rejects
        // a repeat send. `reminderType` narrows to one reminder kind when the
        // caller only cares about one (e.g. resubmit vs first report).
        public async Task<IReadOnlyDictionary<int, DateTime>> GetActiveCareerRemindersAsync(
            IEnumerable<int> studentIds,
            string? reminderType = null)
        {
            var reminders = await _notificationRepository.GetActiveCareerRemindersByStudentIdsAsync(
                studentIds,
                DateTime.UtcNow.AddDays(-CareerReminderCooldownDays));

            return reminders
                .Where(r => reminderType == null || r.Type == reminderType)
                .GroupBy(r => r.StudentId)
                .ToDictionary(g => g.Key, g => g.First().CreatedAt);
        }

        // One-shot encouragement: graduates with no active resume get a
        // single unread nudge (in-app + push). Self-throttling — a live
        // nudge suppresses repeats until read.
        public async Task MaybeNudgeResumeAsync(int studentId)
        {
            try
            {
                var active = await _resumeRepository.GetActiveByStudentIdAsync(studentId);
                if (active != null) return;

                var existing = await _notificationRepository.GetByStudentIdAsync(studentId);
                if (existing.Any(n => n.Type == "RESUME_NUDGE" && !n.IsRead)) return;

                var notification = new Notification
                {
                    StudentId = studentId,
                    Title = "Build your ATS CV in one tap",
                    Message = "Complete your profile and generate an ATS-friendly CV — free, in seconds.",
                    Type = "RESUME_NUDGE",
                    CreatedAt = DateTime.UtcNow
                };
                await _notificationRepository.CreateAsync(notification);

                var tokens = await _pushTokenRepository.GetTokensByStudentIdAsync(studentId);
                await _pushService.SendAsync(tokens, notification.Title, notification.Message,
                    notification.Type, null);
            }
            catch
            {
                // Nudges must never break login.
            }
        }

        public async Task RegisterPushTokenAsync(int studentId, string token, string platform)
        {
            await _pushTokenRepository.UpsertAsync(studentId, token, platform);
        }

        public async Task UnregisterPushTokenAsync(string token)
        {
            await _pushTokenRepository.DeleteByTokenAsync(token);
        }

        public async Task NotifyApplicationStatusChangeAsync(int studentId, string studentEmail, string jobTitle,
            string status, int applicationId)
        {
            // 1. Create in-app notification
            var notification = new Notification
            {
                StudentId = studentId,
                Title = "Application Status Updated",
                Message = $"Your application for \"{jobTitle}\" is now: {status}",
                Type = "APPLICATION_STATUS",
                RelatedId = applicationId,
                CreatedAt = DateTime.UtcNow
            };
            await _notificationRepository.CreateAsync(notification);

            // 2. Send email
            var subject = $"Update on your application for {jobTitle}";
            var (plain, html) = MyApp.Shared.EmailTemplates.ApplicationStatus(jobTitle, status);

            await _emailService.SendEmailAsync(studentEmail, subject, plain, html);

            // 3. Send device push
            var tokens = await _pushTokenRepository.GetTokensByStudentIdAsync(studentId);
            await _pushService.SendAsync(tokens, notification.Title, notification.Message,
                notification.Type, notification.RelatedId);
        }

        public async Task NotifyCommentReplyAsync(int parentAuthorStudentId, string parentAuthorEmail,
            string replierName, string newsTitle, int newsId)
        {
            // In-app notification
            var notification = new Notification
            {
                StudentId = parentAuthorStudentId,
                Title = "New Reply",
                Message = $"{replierName} replied to your comment on \"{newsTitle}\"",
                Type = "COMMENT_REPLY",
                RelatedId = newsId,
                CreatedAt = DateTime.UtcNow
            };
            await _notificationRepository.CreateAsync(notification);

            // Email
            var (replyPlain, replyHtml) = MyApp.Shared.EmailTemplates.CommentReply(replierName, newsTitle);
            await _emailService.SendEmailAsync(parentAuthorEmail,
                $"New reply on \"{newsTitle}\"",
                replyPlain, replyHtml);

            // Device push
            var tokens = await _pushTokenRepository.GetTokensByStudentIdAsync(parentAuthorStudentId);
            await _pushService.SendAsync(tokens, notification.Title, notification.Message,
                notification.Type, notification.RelatedId);
        }

        public async Task NotifyMentionAsync(int mentionedStudentId, string mentionedStudentEmail,
            string mentionerName, string newsTitle, int newsId)
        {
            var notification = new Notification
            {
                StudentId = mentionedStudentId,
                Title = "You were mentioned",
                Message = $"{mentionerName} mentioned you in a comment on \"{newsTitle}\"",
                Type = "MENTION",
                RelatedId = newsId,
                CreatedAt = DateTime.UtcNow
            };
            await _notificationRepository.CreateAsync(notification);

            var (mentionPlain, mentionHtml) = MyApp.Shared.EmailTemplates.Mention(mentionerName, newsTitle);
            await _emailService.SendEmailAsync(mentionedStudentEmail,
                $"You were mentioned in \"{newsTitle}\"",
                mentionPlain, mentionHtml);

            var tokens = await _pushTokenRepository.GetTokensByStudentIdAsync(mentionedStudentId);
            await _pushService.SendAsync(tokens, notification.Title, notification.Message,
                notification.Type, notification.RelatedId);
        }

        public async Task NotifyNewsPostedAsync(string newsTitle, int newsId)
        {
            var allStudents = await _studentRepository.GetAllAsync();
            var targets = allStudents.Where(s => s.IsActive).ToList();

            foreach (var student in targets)
            {
                await _notificationRepository.CreateAsync(new Notification
                {
                    StudentId = student.Id,
                    Title = "New Post",
                    Message = $"New news post: \"{newsTitle}\"",
                    Type = "NEWS",
                    RelatedId = newsId,
                    CreatedAt = DateTime.UtcNow
                });
            }

            var tokens = await _pushTokenRepository.GetTokensForActiveStudentsAsync(graduatesOnly: false);
            await _pushService.SendAsync(tokens, "New Post", $"New news post: \"{newsTitle}\"", "NEWS", newsId);
        }

        public async Task NotifyJobPostedAsync(string jobTitle, int jobId)
        {
            var allStudents = await _studentRepository.GetAllAsync();
            var targets = allStudents.Where(s => s.IsActive &&
                s.SchoolYear.Trim().Equals("Graduate", StringComparison.OrdinalIgnoreCase)).ToList();

            foreach (var student in targets)
            {
                await _notificationRepository.CreateAsync(new Notification
                {
                    StudentId = student.Id,
                    Title = "New Job",
                    Message = $"New job listing: \"{jobTitle}\"",
                    Type = "JOB",
                    RelatedId = jobId,
                    CreatedAt = DateTime.UtcNow
                });
            }

            var tokens = await _pushTokenRepository.GetTokensForActiveStudentsAsync(graduatesOnly: true);
            await _pushService.SendAsync(tokens, "New Job", $"New job listing: \"{jobTitle}\"", "JOB", jobId);
        }

        public async Task NotifyEventPostedAsync(string eventTitle, int eventId)
        {
            var allStudents = await _studentRepository.GetAllAsync();
            var targets = allStudents.Where(s => s.IsActive).ToList();

            foreach (var student in targets)
            {
                await _notificationRepository.CreateAsync(new Notification
                {
                    StudentId = student.Id,
                    Title = "New Event",
                    Message = $"New alumni event: \"{eventTitle}\"",
                    Type = "EVENT",
                    RelatedId = eventId,
                    CreatedAt = DateTime.UtcNow
                });
            }

            var tokens = await _pushTokenRepository.GetTokensForActiveStudentsAsync(graduatesOnly: false);
            await _pushService.SendAsync(tokens, "New Event", $"New alumni event: \"{eventTitle}\"", "EVENT", eventId);
        }

        // A reviewed post suggestion: the submitter learns the outcome and
        // the admin's note (approve links to the published News post).
        public async Task NotifySuggestionReviewedAsync(int studentId, bool approved, string title, string? note, int? newsId)
        {
            var message = approved
                ? $"Your post \"{title}\" is now live in the Community feed."
                : $"Your post \"{title}\" was not approved{(string.IsNullOrWhiteSpace(note) ? "." : $": {note}")}";

            var notification = new Notification
            {
                StudentId = studentId,
                Title = approved ? "Post Approved" : "Post Not Approved",
                Message = message,
                Type = "SUGGESTION",
                RelatedId = newsId,
                CreatedAt = DateTime.UtcNow
            };
            await _notificationRepository.CreateAsync(notification);

            var tokens = await _pushTokenRepository.GetTokensByStudentIdAsync(studentId);
            await _pushService.SendAsync(tokens, notification.Title, notification.Message,
                notification.Type, notification.RelatedId);
        }
    }
}
