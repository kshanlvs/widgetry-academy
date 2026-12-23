import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:widgetry_academy/core/error/exceptions.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart' show friendlyError;
import 'package:widgetry_academy/features/exams/domain/exam.dart';

class ExamState {
  const ExamState({this.paper, this.index = 0, this.answers = const {}, this.left = Duration.zero, this.submitting = false, this.result, this.error, this.expired = false});

  /// Null while the test is being prepared, or when it couldn't start ([error] says why).
  final ExamPaper? paper;
  final int index;

  /// Question id → chosen option ids, in order for "order" questions.
  final Map<String, List<String>> answers;
  final Duration left;
  final bool submitting;
  final ExamResult? result;
  final String? error;

  /// The server no longer accepts this attempt (too late, or already sent).
  final bool expired;

  ExamQuestion get question => paper!.questions[index];
  bool get isLast => index == paper!.questions.length - 1;
  bool get timeUp => paper != null && left <= Duration.zero;
  bool get running => paper != null && result == null && !expired;
  int get unanswered => paper!.questions.where((q) => (answers[q.id] ?? const []).isEmpty).length;

  ExamState copyWith({int? index, Map<String, List<String>>? answers, Duration? left, bool? submitting, ExamResult? result, String? error, bool? expired}) => ExamState(
        paper: paper,
        index: index ?? this.index,
        answers: answers ?? this.answers,
        left: left ?? this.left,
        submitting: submitting ?? this.submitting,
        result: result ?? this.result,
        error: error,
        expired: expired ?? this.expired,
      );
}

/// One attempt at a skill test: starts it, keeps the answers and the time, and submits.
class ExamCubit extends Cubit<ExamState> {
  ExamCubit(this._repo, this.level, {DateTime Function()? clock}) : _now = clock ?? DateTime.now, super(const ExamState());
  final ExamsRepository _repo;
  final String level;
  final DateTime Function() _now;
  Timer? _timer;
  DateTime? _ends;

  Future<void> start() async {
    _timer?.cancel();
    emit(const ExamState());
    try {
      final paper = await _repo.start(level);
      if (isClosed) return;
      if (paper.questions.isEmpty) {
        emit(const ExamState(error: "This test isn't available right now. Please try again later."));
        return;
      }
      // Counted from now on the phone's own clock, so a phone set to the wrong time still gets the full time
      _ends = _now().add(Duration(minutes: paper.minutes));
      emit(ExamState(paper: paper, left: Duration(minutes: paper.minutes)));
      _timer = Timer.periodic(const Duration(seconds: 1), (_) => tickClock());
    } catch (e) {
      if (!isClosed) emit(ExamState(error: friendlyError(e)));
    }
  }

  /// Called every second. Hands the test in when the time is up.
  void tickClock() {
    if (!state.running || state.timeUp) return;
    final left = _ends!.difference(_now());
    emit(state.copyWith(left: left.isNegative ? Duration.zero : left, error: state.error));
    if (state.timeUp) submit();
  }

  void choose(String optionId) {
    if (!state.running || state.submitting || state.timeUp) return;
    final q = state.question;
    final now = state.answers[q.id] ?? const <String>[];
    final next = q.type == QuestionType.multi
        ? (now.contains(optionId) ? [for (final x in now) if (x != optionId) x] : [...now, optionId])
        : [optionId];
    emit(state.copyWith(answers: {...state.answers, q.id: next}));
  }

  /// The order shown for an "order" question: the student's, or the shuffled one they were given.
  List<String> orderOf(ExamQuestion q) => state.answers[q.id] ?? [for (final o in q.options) o.id];

  void move(int from, int by) {
    if (!state.running || state.submitting || state.timeUp) return;
    final q = state.question;
    final ids = [...orderOf(q)];
    final to = from + by;
    if (to < 0 || to >= ids.length) return;
    ids.insert(to, ids.removeAt(from));
    emit(state.copyWith(answers: {...state.answers, q.id: ids}));
  }

  void goTo(int i) {
    if (state.paper == null || i < 0 || i >= state.paper!.questions.length) return;
    emit(state.copyWith(index: i));
  }

  void goToUnanswered() => goTo(state.paper!.questions.indexWhere((q) => (state.answers[q.id] ?? const []).isEmpty));

  /// The answers stay on screen if this fails, so the student can send them again.
  Future<void> submit() async {
    if (!state.running || state.submitting) return;
    emit(state.copyWith(submitting: true));
    try {
      final r = await _repo.submit(state.paper!.token, state.answers);
      _timer?.cancel();
      if (!isClosed) emit(state.copyWith(submitting: false, result: r));
    } catch (e) {
      if (isClosed) return;
      final gone = e is ServerException && (e.statusCode == 410 || e.statusCode == 409);
      if (gone) _timer?.cancel();
      emit(state.copyWith(submitting: false, error: friendlyError(e), expired: gone));
    }
  }

  /// A guest passed and then signed in: the result becomes a badge on their account.
  Future<void> claimBadge() async {
    final claim = state.result?.claim;
    if (claim == null || state.submitting) return;
    emit(state.copyWith(submitting: true));
    try {
      final b = await _repo.claim(claim);
      if (!isClosed) emit(state.copyWith(submitting: false, result: state.result!.withBadge(b)));
    } catch (e) {
      if (!isClosed) emit(state.copyWith(submitting: false, error: friendlyError(e)));
    }
  }

  @override
  Future<void> close() {
    _timer?.cancel();
    return super.close();
  }
}
