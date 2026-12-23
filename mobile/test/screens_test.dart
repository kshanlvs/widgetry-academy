import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/courses/presentation/widgets/student_hub.dart';
import 'package:widgetry_academy/features/demos/domain/demo.dart';
import 'package:widgetry_academy/features/demos/presentation/demo_sheet.dart';
import 'package:widgetry_academy/features/exams/domain/exam.dart';
import 'package:widgetry_academy/features/exams/presentation/exam_cubit.dart';
import 'package:widgetry_academy/features/exams/presentation/exam_page.dart';
import 'package:widgetry_academy/features/exams/presentation/skill_tests_page.dart';
import 'package:widgetry_academy/features/payments/domain/payments.dart';

import 'helpers/app.dart';
import 'helpers/exams.dart';

/// Lays out the student screens at a small phone size, in light and dark and with large text (any overflow fails).
/// With SCREENS_DIR set, also saves a picture of each: SCREENS_DIR=build/screens flutter test test/screens_test.dart
final _dir = Platform.environment['SCREENS_DIR'];

Future<void> _loadFonts() async {
  final root = Platform.environment['FLUTTER_ROOT'];
  if (_dir == null || root == null) return;
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) {
      l.addFont(File('$root/bin/cache/artifacts/material_fonts/$f').readAsBytes().then((b) => ByteData.view(b.buffer)));
    }
    await l.load();
  }

  await load('Roboto', ['Roboto-Regular.ttf', 'Roboto-Medium.ttf', 'Roboto-Bold.ttf']);
  await load('monospace', ['Roboto-Regular.ttf']);
  await load('MaterialIcons', ['MaterialIcons-Regular.otf']);
}

void main() {
  setUpAll(_loadFonts);

  Future<void> shoot(WidgetTester tester, String name, Widget Function() home) async {
    for (final (suffix, dark, scale) in [('light', false, 1.0), ('dark', true, 1.0), ('large-text', false, 1.6)]) {
      tester.view
        ..devicePixelRatio = 2
        ..physicalSize = const Size(720, 1520);
      addTearDown(tester.view.reset);
      final key = GlobalKey();
      await tester.pumpWidget(KeyedSubtree(
        key: UniqueKey(),
        child: RepaintBoundary(
          key: key,
          child: testApp(Builder(builder: (c) => MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)), child: home())), dark: dark),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 700));
      await tester.pump(const Duration(milliseconds: 300));
      expect(tester.takeException(), isNull, reason: '$name $suffix');
      if (_dir != null) {
        await tester.runAsync(() async {
          final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
          final png = await image.toByteData(format: ui.ImageByteFormat.png);
          File('$_dir/$name-$suffix.png')
            ..createSync(recursive: true)
            ..writeAsBytesSync(png!.buffer.asUint8List());
        });
      }
      await tester.pump(const Duration(seconds: 3));
      await tester.pump();
    }
  }

  void none() {}

  testWidgets('courses tab: visitor and student', (tester) async {
    Widget hub({List<BatchSummary> batches = const [], List<EnrolledCourse> waiting = const [], DemoBooking? demo}) =>
        Scaffold(appBar: AppBar(title: const Text('Your learning')), body: SingleChildScrollView(child: StudentHubView(batches: batches, waiting: waiting, demo: demo, onTests: none, onDemo: none, onJoinDemo: (_) {})));
    await shoot(tester, 'hub-visitor', hub);
    await shoot(
      tester,
      'hub-student',
      () => hub(
        batches: [BatchSummary.fromJson({'id': 1, 'title': 'Bloc Crash Course, Jan', 'course': 'bloc-crash-course', 'attendance': {'attended': 1}, 'sessions': [{'id': 1, 'no': 1}, {'id': 2, 'no': 2}]})],
        waiting: const [EnrolledCourse(kind: 'flagship', slug: 'flutter-in-10-days', title: 'Flutter in 10 Days', status: 'enrolled')],
        demo: DemoBooking(courseName: 'Flutter, Bloc & Clean Architecture', status: 'booked', scheduledAt: DateTime(2027, 1, 2, 18), meetingLink: 'https://meet.example/x'),
      ),
    );
  });

  testWidgets('skill tests', (tester) async {
    const data = ExamLevels(attemptsPerDay: 5, levels: [
      ExamLevel(id: 'junior', name: 'Junior', questions: 15, minutes: 20, pass: 70),
      ExamLevel(id: 'mid', name: 'Mid level', questions: 15, minutes: 25, pass: 70),
      ExamLevel(id: 'senior', name: 'Senior', questions: 15, minutes: 30, pass: 70),
    ]);
    const mine = MyExams(badges: [ExamBadge(id: 'b', level: 'junior', score: 93, distinction: true)], attempts: [ExamAttempt(level: 'mid', score: 53, at: null)]);
    await shoot(tester, 'tests', () => Scaffold(appBar: AppBar(title: const Text('Flutter skill tests')), body: SkillTestsView(data: data, mine: mine, signedIn: true, onStart: (_) {}, onSignIn: none, onBadge: (_) {})));
  });

  testWidgets('taking a test', (tester) async {
    for (final (name, index) in [('question-single', 0), ('question-multi', 1), ('question-order', 2)]) {
      final c = ExamCubit(FakeExams(), 'junior');
      await c.start();
      c.goTo(index);
      if (index < 2) c.choose('b');
      await shoot(tester, name, () => BlocProvider.value(value: c, child: ExamView(onSignIn: none, onBadge: (_) {})));
      await c.close();
    }
    for (final (name, result) in [
      ('result-passed', const ExamResult(correct: 14, total: 15, score: 93, pass: 70, passed: true, distinction: true, review: review, claim: 'c')),
      ('result-failed', const ExamResult(correct: 8, total: 15, score: 53, pass: 70, passed: false, review: review)),
    ]) {
      final c = ExamCubit(FakeExams(result: result), 'junior');
      await c.start();
      await c.submit();
      await shoot(tester, name, () => BlocProvider.value(value: c, child: ExamView(onSignIn: none, onBadge: (_) {})));
      await c.close();
    }
  });

  testWidgets('demo form', (tester) async {
    await shoot(
      tester,
      'demo-form',
      () => Scaffold(body: SafeArea(child: DemoForm(name: 'Asha Roy', phone: '9876543210', courses: () async => CatalogCourse.fallback, onBook: (_) async => false, onWhatsApp: (_) {}))),
    );
  });
}
