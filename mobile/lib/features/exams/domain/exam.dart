/// The Flutter skill tests (the website's Exam Center). Questions are drawn and marked on the server,
/// so the answers never reach the phone before the test is submitted.
library;

int _int(Object? v) => (v as num?)?.round() ?? int.tryParse('$v') ?? 0;
List<Map<String, dynamic>> _maps(Object? v) => (v as List? ?? const []).whereType<Map<String, dynamic>>().toList();
List<String> _strings(Object? v) => [for (final x in (v as List? ?? const [])) '$x'];

/// Junior, Mid level or Senior, from GET /exam/levels.
class ExamLevel {
  const ExamLevel({required this.id, required this.name, required this.questions, required this.minutes, required this.pass, this.topics = const []});
  final String id;
  final String name;
  final int questions;
  final int minutes;

  /// Percent needed to pass.
  final int pass;
  final List<String> topics;

  /// Who the level is for, in the same words as the website's dashboard.
  String get audience => switch (id) { 'junior' => 'Up to 2 years of Flutter', 'mid' => '2 to 5 years', 'senior' => '5 years or more', _ => '' };

  factory ExamLevel.fromJson(Map<String, dynamic> j) => ExamLevel(
        id: '${j['id'] ?? ''}',
        name: '${j['name'] ?? ''}',
        questions: _int(j['questions']),
        minutes: _int(j['minutes']),
        pass: _int(j['pass']),
        topics: _strings(j['topics']),
      );
}

class ExamLevels {
  const ExamLevels({required this.levels, required this.attemptsPerDay});
  final List<ExamLevel> levels;
  final int attemptsPerDay;

  factory ExamLevels.fromJson(Map<String, dynamic> j) =>
      ExamLevels(levels: [for (final l in _maps(j['levels'])) ExamLevel.fromJson(l)], attemptsPerDay: _int(j['attemptsPerDay']));
}

/// single: one right answer. multi: every right answer. order: put the items in order.
enum QuestionType { single, multi, order }

class ExamOption {
  const ExamOption(this.id, this.text);
  final String id;
  final String text;
}

class ExamQuestion {
  const ExamQuestion({required this.id, required this.topic, required this.type, required this.prompt, this.code, required this.options});
  final String id;
  final String topic;
  final QuestionType type;
  final String prompt;
  final String? code;
  final List<ExamOption> options;

  String textOf(String optionId) => options.where((o) => o.id == optionId).firstOrNull?.text ?? '';

  factory ExamQuestion.fromJson(Map<String, dynamic> j) => ExamQuestion(
        id: '${j['id'] ?? ''}',
        topic: '${j['topic'] ?? ''}',
        type: QuestionType.values.asNameMap()['${j['type']}'] ?? QuestionType.single,
        prompt: '${j['prompt'] ?? ''}',
        code: j['code'] == null || '${j['code']}'.isEmpty ? null : '${j['code']}',
        options: [for (final o in _maps(j['options'])) ExamOption('${o['id']}', '${o['text'] ?? ''}')],
      );
}

/// A started test. [token] is signed by the server and can be submitted once.
class ExamPaper {
  const ExamPaper({required this.token, required this.level, required this.levelName, required this.minutes, required this.pass, required this.questions});
  final String token;
  final String level;
  final String levelName;
  final int minutes;
  final int pass;
  final List<ExamQuestion> questions;

  factory ExamPaper.fromJson(Map<String, dynamic> j) => ExamPaper(
        token: '${j['token'] ?? ''}',
        level: '${j['level'] ?? ''}',
        levelName: '${j['levelName'] ?? ''}',
        minutes: _int(j['minutes']),
        pass: _int(j['pass']),
        questions: [for (final q in _maps(j['questions'])) ExamQuestion.fromJson(q)],
      );
}

/// How one question went, with the right answer and why.
class ExamReview {
  const ExamReview({required this.id, required this.correct, required this.given, required this.answer, required this.explain});
  final String id;
  final bool correct;
  final List<String> given;
  final List<String> answer;
  final String explain;

  factory ExamReview.fromJson(Map<String, dynamic> j) =>
      ExamReview(id: '${j['id'] ?? ''}', correct: j['correct'] == true, given: _strings(j['given']), answer: _strings(j['answer']), explain: '${j['explain'] ?? ''}');
}

class ExamBadge {
  const ExamBadge({required this.id, required this.level, required this.score, this.distinction = false});
  final String id;
  final String level;
  final int score;
  final bool distinction;

  factory ExamBadge.fromJson(Map<String, dynamic> j) =>
      ExamBadge(id: '${j['id'] ?? ''}', level: '${j['level'] ?? ''}', score: _int(j['score']), distinction: j['distinction'] == true);
}

class ExamResult {
  const ExamResult({required this.correct, required this.total, required this.score, required this.pass, required this.passed, this.distinction = false, this.review = const [], this.badge, this.claim});
  final int correct;
  final int total;
  final int score;
  final int pass;
  final bool passed;
  final bool distinction;
  final List<ExamReview> review;

  /// Given when a signed-in student passes.
  final ExamBadge? badge;

  /// Given when a guest passes: turned into a badge after they sign in.
  final String? claim;

  ExamResult withBadge(ExamBadge b) =>
      ExamResult(correct: correct, total: total, score: score, pass: pass, passed: passed, distinction: distinction, review: review, badge: b);

  factory ExamResult.fromJson(Map<String, dynamic> j) => ExamResult(
        correct: _int(j['correct']),
        total: _int(j['total']),
        score: _int(j['score']),
        pass: _int(j['pass']),
        passed: j['passed'] == true,
        distinction: j['distinction'] == true,
        review: [for (final r in _maps(j['review'])) ExamReview.fromJson(r)],
        badge: j['badge'] is Map<String, dynamic> ? ExamBadge.fromJson(j['badge'] as Map<String, dynamic>) : null,
        claim: j['claim'] is String ? j['claim'] as String : null,
      );
}

class ExamAttempt {
  const ExamAttempt({required this.level, required this.score, required this.at});
  final String level;
  final int score;
  final DateTime? at;
}

/// The signed-in student's badges and recent attempts.
class MyExams {
  const MyExams({this.badges = const [], this.attempts = const []});
  final List<ExamBadge> badges;
  final List<ExamAttempt> attempts;

  ExamBadge? badgeFor(String level) => badges.where((b) => b.level == level).firstOrNull;

  /// Best score at a level, or null if it was never taken.
  int? best(String level) {
    final scores = [for (final a in attempts) if (a.level == level) a.score, if (badgeFor(level) case final ExamBadge b) b.score];
    return scores.isEmpty ? null : scores.reduce((a, b) => a > b ? a : b);
  }

  int leftToday(String level, int perDay, {DateTime? now}) {
    final since = (now ?? DateTime.now()).subtract(const Duration(days: 1));
    final used = attempts.where((a) => a.level == level && a.at != null && a.at!.isAfter(since)).length;
    return (perDay - used).clamp(0, perDay);
  }

  factory MyExams.fromJson(Map<String, dynamic> j) => MyExams(
        badges: [for (final b in _maps(j['badges'])) ExamBadge.fromJson(b)],
        attempts: [for (final a in _maps(j['attempts'])) ExamAttempt(level: '${a['level']}', score: _int(a['score']), at: DateTime.tryParse('${a['at'] ?? ''}')?.toLocal())],
      );
}

abstract interface class ExamsRepository {
  Future<ExamLevels> levels();
  Future<MyExams> mine();
  Future<ExamPaper> start(String level);
  Future<ExamResult> submit(String token, Map<String, List<String>> answers);
  Future<ExamBadge> claim(String claim);
}
