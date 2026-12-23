import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/features/exams/domain/exam.dart';

/// Talks to the Jobs API for the skill tests. Works signed out too; signed in, results are saved to the account.
class ApiExamsRepository implements ExamsRepository {
  ApiExamsRepository(this._api);
  final ApiClient _api;

  @override
  Future<ExamLevels> levels() async => ExamLevels.fromJson(await _api.get('/exam/levels'));

  @override
  Future<MyExams> mine() async => MyExams.fromJson(await _api.get('/exam/mine'));

  @override
  Future<ExamPaper> start(String level) async => ExamPaper.fromJson(await _api.post('/exam/start', body: {'level': level}));

  @override
  Future<ExamResult> submit(String token, Map<String, List<String>> answers) async =>
      ExamResult.fromJson(await _api.post('/exam/submit', body: {'token': token, 'answers': answers}));

  @override
  Future<ExamBadge> claim(String claim) async =>
      ExamBadge.fromJson((await _api.post('/exam/claim', body: {'claim': claim}))['badge'] as Map<String, dynamic>? ?? const {});
}
