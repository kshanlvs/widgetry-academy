import 'package:widgetry_academy/core/result/result.dart';
import 'package:widgetry_academy/features/jobs/domain/entities/job.dart';
import 'package:widgetry_academy/features/jobs/domain/entities/job_filter.dart';
import 'package:widgetry_academy/features/jobs/domain/entities/jobs_meta.dart';

/// What an employer sees counted for a job. The names are the server's.
enum JobEvent { view, apply }

abstract interface class JobsRepository {
  Future<Result<JobsMeta>> getMeta();
  Future<Result<JobsResult>> search(JobFilter filter, {int page = 1, int pageSize = 20});
  Future<Result<Job>> getJob(String id);
  Future<Result<Unit>> report(String jobId, {required String reason, String? details});

  /// Counts that a job was opened or its apply button pressed, for the employer's dashboard. Once per app run for each job.
  Future<Result<Unit>> countEvent(String jobId, JobEvent event);

  // Saved jobs live on the phone
  Future<Result<List<Job>>> savedJobs();
  Future<Result<bool>> isSaved(String jobId);
  /// Returns true if the job is now saved, false if it was removed.
  Future<Result<bool>> toggleSaved(Job job);
}
