import 'package:widgetry_academy/features/exams/domain/exam.dart';

const paper = ExamPaper(token: 't1', level: 'junior', levelName: 'Junior', minutes: 20, pass: 70, questions: [
  ExamQuestion(
    id: 'q1',
    topic: 'State',
    type: QuestionType.single,
    prompt: 'A button calls setState three times in one tap. How many times does build() run?',
    code: 'onPressed: () {\n  setState(() => a++);\n  setState(() => b++);\n  setState(() => c++);\n}',
    options: [ExamOption('a', 'Three times, once per setState'), ExamOption('b', 'Once, in the next frame'), ExamOption('c', 'Zero, because the calls cancel each other')],
  ),
  ExamQuestion(id: 'q2', topic: 'Lifecycle', type: QuestionType.multi, prompt: 'Which of these belong in dispose()?', options: [ExamOption('a', 'Cancelling a stream subscription'), ExamOption('b', 'Disposing a controller'), ExamOption('c', 'Calling setState')]),
  ExamQuestion(id: 'q3', topic: 'Lifecycle', type: QuestionType.order, prompt: 'Put these in the order they run.', options: [ExamOption('a', 'build'), ExamOption('b', 'initState'), ExamOption('c', 'dispose')]),
]);

const review = [
  ExamReview(id: 'q1', correct: true, given: ['b'], answer: ['b'], explain: 'The framework rebuilds a dirty element once, when the next frame is drawn.'),
  ExamReview(id: 'q2', correct: false, given: ['a'], answer: ['a', 'b'], explain: 'Release what the State created.'),
];

class FakeExams implements ExamsRepository {
  FakeExams({this.result = const ExamResult(correct: 3, total: 3, score: 100, pass: 70, passed: true, distinction: true, review: review, claim: 'c1')});
  ExamResult result;
  Object? startError, submitError;
  Map<String, List<String>>? sent;
  int submits = 0;

  @override
  Future<ExamLevels> levels() async => const ExamLevels(levels: [], attemptsPerDay: 5);
  @override
  Future<MyExams> mine() async => const MyExams();
  @override
  Future<ExamPaper> start(String level) async => startError == null ? paper : throw startError!;
  @override
  Future<ExamResult> submit(String token, Map<String, List<String>> answers) async {
    submits++;
    if (submitError != null) throw submitError!;
    sent = answers;
    return result;
  }

  @override
  Future<ExamBadge> claim(String claim) async => const ExamBadge(id: 'b1', level: 'junior', score: 100);
}
