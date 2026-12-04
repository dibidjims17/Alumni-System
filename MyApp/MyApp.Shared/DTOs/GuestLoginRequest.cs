using System.ComponentModel.DataAnnotations;

namespace MyApp.Shared.DTOs
{
    // Trial build: the web client generates one UUID per browser (stored in
    // localStorage) and sends it here to get-or-create its guest account, so
    // every submission stays attributable to a distinct tester without any
    // login UI.
    public class GuestLoginRequest
    {
        [Required(AllowEmptyStrings = false)]
        [StringLength(64, MinimumLength = 8)]
        public string DeviceId { get; set; } = string.Empty;
    }
}
