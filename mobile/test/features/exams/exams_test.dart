import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:widgetry_academy/core/error/exceptions.dart';
import 'package:widgetry_academy/core/widgets/confetti.dart';
import 'package:widgetry_academy/features/exams/domain/exam.dart';
import 'package:widgetry_academy/features/exams/presentation/exam_cubit.dart';
import 'package:widgetry_academy/features/exams/presentation/exam_page.dart';

import '../../helpers/app.dart';
import '../../helpers/exams.dart';

void main() {
  group('reading the server', () {
    test('a paper with all three question types', () {
      final p = ExamPaper.fromJson({
        'token': 't', 'level': 'mid', 'levelName': 'Mid level', 'minutes': 25, 'pass': 70,
        'questions': [
          {'id': 'x', 'topic': 'Keys', 'type': 'order', 'prompt': 'P', 'code': null, 'options': [{'id': 'a', 'text': 'A'}, {'id': 'b', 'text': 'B'}]},
          {'id': 'y', 'topic': 'Keys', 'type': 'single', 'prompt': 'P', 'code': 'x();', 'options': <Object>[]},
        ],
      });
      expect(p.questions.first.type, QuestionType.order);
      expect(p.questions.first.code, isNull);
      expect(p.questions.first.textOf('b'), 'B');
      expect(p.questions.last.code, 'x();');
    });

    test('best score and attempts left count only that level and the last day', () {
      final now = DateTime(2026, 12, 23, 12);
      final m = MyExams(badges: const [ExamBadge(id: 'b', level: 'junior', score: 80)], attempts: [
        ExamAttempt(level: 'junior', score: 60, at: now.subtract(const Duration(hours: 2))),
        ExamAttempt(level: 'junior', score: 80, at: now.subtract(const Duration(days: 3))),
        ExamAttempt(level: 'mid', score: 95, at: now),
      ]);
      expect(m.best('junior'), 80);
      expect(m.best('senior'), isNull);
      expect(m.leftToday('junior', 3, now: now), 2);
    });
  });

  group('taking a test', () {
    late FakeExams repo;
    late DateTime now;
    late ExamCubit cubit;

    setUp(() async {
      repo = FakeExams();
      now = DateTime(2026, 12, 23, 10);
      cubit = ExamCubit(repo, 'junior', clock: () => now);
      await cubit.start();
    });
    tearDown(() => cubit.close());

    test('single keeps one answer, multi toggles, order starts from the shown order', () async {
      cubit..choose('a')..choose('b')..goTo(1)..choose('a')..choose('b')..choose('a')..goTo(2);
      expect(cubit.state.unanswered, 1);
      cubit.move(1, -1);
      expect(cubit.state.unanswered, 0);
      await cubit.submit();
      expect(repo.sent, {'q1': ['b'], 'q2': ['b'], 'q3': ['b', 'a', 'c']});
      expect(cubit.state.result!.passed, isTrue);
    });

    test('hands the answers in once when the time is up', () async {
      cubit.choose('b');
      now = now.add(const Duration(minutes: 21));
      cubit..tickClock()..tickClock();
      await Future<void>.delayed(Duration.zero);
      expect(repo.submits, 1);
      expect(repo.sent, {'q1': ['b']});
      expect(cubit.state.result, isNotNull);
    });

    test('a lost connection keeps the answers so they can be sent again', () async {
      cubit.choose('b');
      repo.submitError = const NetworkException();
      await cubit.submit();
      expect(cubit.state.error, isNotNull);
      expect(cubit.state.expired, isFalse);
      expect(cubit.state.answers['q1'], ['b']);
      repo.submitError = null;
      await cubit.submit();
      expect(cubit.state.result, isNotNull);
    });

    test('an attempt the server has closed ends the test', () async {
      repo.submitError = const ServerException('Time ran out for this attempt.', statusCode: 410);
      await cubit.submit();
      expect(cubit.state.expired, isTrue);
    });

    test('a guest who signs in gets the badge', () async {
      await cubit.submit();
      expect(cubit.state.result!.badge, isNull);
      await cubit.claimBadge();
      expect(cubit.state.result!.badge!.id, 'b1');
      expect(cubit.state.result!.claim, isNull);
    });
  });

  testWidgets('a test from first question to result', (tester) async {
    final repo = FakeExams();
    final cubit = ExamCubit(repo, 'junior');
    addTearDown(cubit.close);
    await cubit.start();
    await tester.pumpWidget(testApp(BlocProvider.value(value: cubit, child: ExamView(onSignIn: () {}, onBadge: (_) {}))));
    expect(find.text('Question 1 of 3'), findsOneWidget);
    await tester.tap(find.text('Once, in the next frame'));
    await tester.pump();
    await tester.tap(find.text('Next'));
    await tester.pump();
    await tester.tap(find.text('Next'));
    await tester.pump();

    // Two questions are still open: the student is warned and taken back to the first of them
    await tester.tap(find.text('Submit answers'));
    await tester.pumpAndSettle();
    expect(find.text('2 questions have no answer'), findsOneWidget);
    await tester.tap(find.text('Go back to them'));
    await tester.pumpAndSettle();
    expect(find.text('Question 2 of 3'), findsOneWidget);

    await tester.tap(find.text('Next'));
    await tester.pump();
    await tester.tap(find.text('Submit answers'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Submit anyway'));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('You passed with distinction'), findsOneWidget);
    expect(find.text('Sign in and save my badge'), findsOneWidget);
    expect(find.byType(ConfettiBurst), findsOneWidget);
    await tester.pump(const Duration(seconds: 3));
    await tester.pump();
    expect(find.byType(ConfettiBurst), findsNothing);
  });

  testWidgets('no confetti when animations are off', (tester) async {
    await tester.pumpWidget(testApp(const MediaQuery(data: MediaQueryData(disableAnimations: true), child: Scaffold(body: ConfettiOnShow()))));
    await tester.pump();
    expect(find.byType(ConfettiBurst), findsNothing);
  });
}
