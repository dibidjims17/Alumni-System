using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MyApp.Application.Interfaces;
using MyApp.Shared.DTOs;

namespace MyApp.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class NotificationController : ControllerBase
    {
        private readonly INotificationService _notificationService;
        private readonly ILogger<NotificationController> _logger;

        public NotificationController(INotificationService notificationService, ILogger<NotificationController> logger)
        {
            _notificationService = notificationService;
            _logger = logger;
        }

        private int GetStudentId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        [HttpGet]
        public async Task<IActionResult> GetMyNotifications()
        {
            var result = await _notificationService.GetMyNotificationsAsync(GetStudentId());
            return Ok(result);
        }

        [HttpGet("unread-count")]
        public async Task<IActionResult> GetUnreadCount()
        {
            var count = await _notificationService.GetUnreadCountAsync(GetStudentId());
            return Ok(new { count });
        }

        [HttpPut("{id}/read")]
        public async Task<IActionResult> MarkAsRead(int id)
        {
            var success = await _notificationService.MarkAsReadAsync(id, GetStudentId());
            if (!success) return NotFound();
            return Ok(new { message = "Marked as read." });
        }

        [HttpPut("read-all")]
        public async Task<IActionResult> MarkAllAsRead()
        {
            await _notificationService.MarkAllAsReadAsync(GetStudentId());
            return Ok(new { message = "All notifications marked as read." });
        }

        // Registers this device's Expo push token for the logged-in student.
        [HttpPut("push-token")]
        public async Task<IActionResult> RegisterPushToken([FromBody] RegisterPushTokenRequest request)
        {
            var studentId = GetStudentId();
            await _notificationService.RegisterPushTokenAsync(studentId, request.Token, request.Platform);
            // Log enough to match a device against later push attempts
            // without storing the full token.
            var prefix = request.Token.Length > 24 ? request.Token.Substring(0, 24) : request.Token;
            _logger.LogInformation(
                "Push token registered: student {StudentId}, platform {Platform}, token {TokenPrefix}...",
                studentId, request.Platform, prefix);
            return Ok(new { message = "Push token registered." });
        }

        [HttpPost("push-token/unregister")]
        public async Task<IActionResult> UnregisterPushToken([FromBody] RegisterPushTokenRequest request)
        {
            await _notificationService.UnregisterPushTokenAsync(request.Token);
            return Ok(new { message = "Push token removed." });
        }
    }
}