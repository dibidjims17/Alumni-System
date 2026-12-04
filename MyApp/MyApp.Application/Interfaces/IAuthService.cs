using MyApp.Domain.Entities;
using MyApp.Shared.DTOs;

namespace MyApp.Application.Interfaces
{
    public interface IAuthService
    {
        Task<LoginResponse?> LoginAsync(LoginRequest request, string ipAddress);
        Task<(bool Success, string Message, LoginResponse? Response)> GuestLoginAsync(GuestLoginRequest request, string ipAddress);
        Task<(bool Success, string Message, LoginResponse? Response)> LoginWithGoogleAsync(string idToken, string ipAddress);
        Task<(bool Success, string Message)> ChangePasswordAsync(int studentId, ChangePasswordRequest request, string ipAddress);
        Task ForgotPasswordAsync(ForgotPasswordRequest request);
        Task<(bool Success, string Message)> ResetPasswordAsync(ResetPasswordRequest request);
    }
}