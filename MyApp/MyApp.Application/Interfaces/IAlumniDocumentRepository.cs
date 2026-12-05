using MyApp.Domain.Entities;

namespace MyApp.Application.Interfaces
{
    public interface IAlumniDocumentRepository
    {
        Task<List<AlumniDocument>> GetByStudentIdAsync(int studentId);
        Task<AlumniDocument?> GetByIdAsync(int id);
        Task CreateAsync(AlumniDocument document);
        Task UpdateAsync(AlumniDocument document);
        Task DeleteAsync(AlumniDocument document);
        Task<List<AlumniDocument>?> GetByStudentNumberAsync(string studentNumber);
        // Pending document releases across all students — sidebar badge.
        Task<int> CountPendingAsync();
    }
}