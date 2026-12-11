using MyApp.Domain.Entities;

namespace MyApp.Application.Interfaces
{
    public interface IJobRepository
    {
        Task<List<Job>> GetActiveAsync(int page, int pageSize, string? search = null, decimal? minSalary = null, decimal? maxSalary = null);
        Task<int> GetTotalCountAsync(string? search = null, decimal? minSalary = null, decimal? maxSalary = null);
        Task<List<Job>> GetAdminListAsync(int page, int pageSize, string? search = null, decimal? minSalary = null, decimal? maxSalary = null, string? status = null);
        Task<int> GetAdminTotalCountAsync(string? search = null, decimal? minSalary = null, decimal? maxSalary = null, string? status = null);
        Task<Job?> GetByIdAsync(int id);
        Task CreateAsync(Job job);
        Task UpdateAsync(Job job);
        Task DeleteAsync(Job job);
        Task<int> GetActiveCountAsync();

        // Applications
        Task<JobApplication?> GetApplicationAsync(int jobId, int studentId);
        Task<JobApplication?> GetApplicationByIdAsync(int applicationId);
        Task<List<JobApplication>> GetApplicationsByJobIdAsync(int jobId);
        Task<List<JobApplication>> GetApplicationsByStudentIdAsync(int studentId);
        Task CreateApplicationAsync(JobApplication application);
        Task UpdateApplicationAsync(JobApplication application);
        Task AddApplicationHistoryAsync(JobApplicationHistory history);
        Task<List<JobApplicationHistory>> GetHistoryByApplicationIdAsync(int applicationId);
        // Jobs with at least one application still awaiting review — sidebar
        // badge counts JOBS to review (one job with 4 pending shows 1).
        Task<int> CountJobsWithPendingApplicationsAsync();

        // Deleted
        Task<Job?> GetByIdIncludingDeletedAsync(int id);
        Task<List<Job>> GetDeletedAsync();
    }
}
