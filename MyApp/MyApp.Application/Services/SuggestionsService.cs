using System.Collections.Generic;
using System.Threading.Tasks;
using MyApp.Application.Interfaces;

namespace MyApp.Application.Services
{
    public class SuggestionsService : ISuggestionsService
    {
        private readonly IAlumniProfileRepository _profileRepository;
        private readonly ISkillRepository _skillRepository;
        private readonly IJobPreferenceRepository _jobPreferenceRepository;

        public SuggestionsService(
            IAlumniProfileRepository profileRepository,
            ISkillRepository skillRepository,
            IJobPreferenceRepository jobPreferenceRepository)
        {
            _profileRepository = profileRepository;
            _skillRepository = skillRepository;
            _jobPreferenceRepository = jobPreferenceRepository;
        }

        public async Task<List<string>> GetSuggestionsAsync(string? term, string? type)
        {
            if (string.IsNullOrWhiteSpace(term))
                return new List<string>();

            var search = term.Trim();

            return type switch
            {
                "location" => await _profileRepository.GetLocationSuggestionsAsync(search),
                "skill" => await _skillRepository.GetSkillSuggestionsAsync(search),
                "jobtitle" => await _jobPreferenceRepository.GetJobTitleSuggestionsAsync(search),
                "industry" => await _jobPreferenceRepository.GetIndustrySuggestionsAsync(search),
                "program" => GetProgramSuggestionsAsync(search),
                _ => new List<string>()
            };
        }

        // The catalog is the source of truth: exactly the school's nine
        // programs, so an abbreviation such as BSIT always recommends one
        // full, uniform value. Legacy values stored on old records (BSCS,
        // MSIT, MSCS) are deliberately not suggested anymore — they stay
        // on those records and still save via ProgramCatalog's pass-through.
        private static List<string> GetProgramSuggestionsAsync(string search) =>
            ProgramCatalog.Search(search);
    }
}
