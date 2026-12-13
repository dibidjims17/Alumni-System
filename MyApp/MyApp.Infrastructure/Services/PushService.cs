using System.Net.Http.Json;
using Microsoft.Extensions.Logging;
using MyApp.Application.Interfaces;

namespace MyApp.Infrastructure.Services
{
    public class PushService : IPushService
    {
        private const string ExpoPushEndpoint = "https://exp.host/--/api/v2/push/send";
        private const int ChunkSize = 100;
        private readonly HttpClient _httpClient;
        private readonly ILogger<PushService> _logger;

        public PushService(HttpClient httpClient, ILogger<PushService> logger)
        {
            _httpClient = httpClient;
            _logger = logger;
        }

        public async Task SendAsync(IReadOnlyCollection<string> tokens, string title, string body, string type, int? relatedId)
        {
            if (tokens.Count == 0)
            {
                // Not an error — the target simply has no device registered.
                // Logged so a "no push arrived" report can be diagnosed.
                _logger.LogInformation(
                    "Push skipped: no registered devices (type {Type}, relatedId {RelatedId})",
                    type, relatedId);
                return;
            }

            _logger.LogInformation(
                "Sending push to {Count} device(s) (type {Type}, relatedId {RelatedId})",
                tokens.Count, type, relatedId);

            var payload = tokens.Select(t => new
            {
                to = t,
                title,
                body,
                sound = "default",
                channelId = "default",
                data = new { type, relatedId }
            }).ToList();

            // Expo accepts up to 100 messages per request.
            for (var i = 0; i < payload.Count; i += ChunkSize)
            {
                var chunk = payload.Skip(i).Take(ChunkSize).ToList();
                try
                {
                    using var response = await _httpClient.PostAsJsonAsync(ExpoPushEndpoint, chunk);
                    var responseBody = await response.Content.ReadAsStringAsync();
                    // Expo returns HTTP 200 even when delivery fails — the
                    // per-ticket error (bad credentials, unregistered device)
                    // rides in the body, so treat any "error" as a failure.
                    if (!response.IsSuccessStatusCode ||
                        responseBody.Contains("\"error\"", StringComparison.Ordinal))
                    {
                        _logger.LogWarning("Expo push failed ({Status}): {Body}", response.StatusCode, responseBody);
                    }
                }
                catch (Exception ex)
                {
                    // Push must never break the main flow (status update, etc.)
                    _logger.LogError(ex, "Expo push request failed");
                }
            }
        }
    }
}
