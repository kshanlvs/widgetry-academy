import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:widgetry_academy/core/config/app_config.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/core/utils/link_launcher.dart';
import 'package:widgetry_academy/core/widgets/common.dart';
import 'package:widgetry_academy/core/widgets/confetti.dart';
import 'package:widgetry_academy/core/widgets/state_views.dart';
import 'package:widgetry_academy/features/auth/presentation/cubit/auth_cubit.dart';
import 'package:widgetry_academy/features/exams/data/exams_repository.dart';
import 'package:widgetry_academy/features/exams/domain/exam.dart';
import 'package:widgetry_academy/features/exams/presentation/exam_cubit.dart';
import 'package:widgetry_academy/features/exams/presentation/skill_tests_page.dart' show ScoreBar;

/// Runs one skill test: questions one at a time against the clock, then the result with every answer explained.
class ExamPage extends StatelessWidget {
  const ExamPage({super.key, required this.level});
  final String level;

  @override
  Widget build(BuildContext context) => BlocProvider(
        create: (_) => ExamCubit(ApiExamsRepository(getIt<ApiClient>()), level)..start(),
        child: Builder(
          // A guest who passes signs in from the result, and comes back to it with the badge saved
          builder: (context) => BlocListener<AuthCubit, AuthState>(
            listenWhen: (a, b) => !a.isSignedIn && b.isSignedIn,
            listener: (context, _) => context.read<ExamCubit>().claimBadge(),
            child: ExamView(
              onSignIn: () => context.push('/sign-in'),
              onBadge: (id) => getIt<LinkLauncher>().openExternal('${AppConfig.siteUrl}/badge.html?id=${Uri.encodeQueryComponent(id)}'),
            ),
          ),
        ),
      );
}

class ExamView extends StatelessWidget {
  const ExamView({super.key, required this.onSignIn, required this.onBadge});
  final VoidCallback onSignIn;
  final ValueChanged<String> onBadge;

  Future<void> _leave(BuildContext context) async {
    final leave = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Leave this test?'),
        content: const Text("Your answers won't be saved or marked."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Keep going')),
          TextButton(onPressed: () => Navigator.pop(d, true), child: const Text('Leave')),
        ],
      ),
    );
    if ((leave ?? false) && context.mounted) Navigator.of(context).pop();
  }

  Future<void> _submit(BuildContext context) async {
    final cubit = context.read<ExamCubit>();
    final n = cubit.state.unanswered;
    if (n > 0 && !cubit.state.timeUp) {
      final send = await showDialog<bool>(
        context: context,
        builder: (d) => AlertDialog(
          title: Text(n == 1 ? '1 question has no answer' : '$n questions have no answer'),
          content: const Text('Unanswered questions count as wrong.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Go back to them')),
            TextButton(onPressed: () => Navigator.pop(d, true), child: const Text('Submit anyway')),
          ],
        ),
      );
      if (send == null) return;
      if (!send) return cubit.goToUnanswered();
    }
    await cubit.submit();
  }

  @override
  Widget build(BuildContext context) => BlocConsumer<ExamCubit, ExamState>(
        listenWhen: (a, b) => b.error != null && b.error != a.error && b.paper != null && !b.expired,
        listener: (context, s) => showMessage(context, s.error!),
        builder: (context, s) {
          final cubit = context.read<ExamCubit>();
          final p = Palette.of(context);
          if (s.paper == null) {
            return Scaffold(
              appBar: AppBar(),
              body: s.error == null ? const LoadingView(message: 'Preparing your test') : ErrorView(title: "The test didn't start", message: s.error!, onRetry: cubit.start),
            );
          }
          if (s.result != null) return _ResultScreen(state: s, onSignIn: onSignIn, onBadge: onBadge);
          if (s.expired) {
            return Scaffold(appBar: AppBar(), body: EmptyView(icon: Icons.timer_off_outlined, title: 'This attempt has ended', message: s.error, action: FilledButton(onPressed: cubit.start, child: const Text('Start a new test'))));
          }
          return PopScope(
            canPop: false,
            onPopInvokedWithResult: (didPop, _) {
              if (!didPop) _leave(context);
            },
            child: Scaffold(
              backgroundColor: p.surface,
              appBar: AppBar(
                backgroundColor: p.surface,
                titleSpacing: 0,
                leading: IconButton(tooltip: 'Leave test', icon: const Icon(Icons.close_rounded), onPressed: () => _leave(context)),
                title: Text('Question ${s.index + 1} of ${s.paper!.questions.length}'),
                actions: [_Clock(left: s.left), const SizedBox(width: Space.lg)],
                bottom: PreferredSize(
                  preferredSize: const Size.fromHeight(4),
                  child: LinearProgressIndicator(minHeight: 4, value: (s.index + 1) / s.paper!.questions.length, backgroundColor: p.soft, color: p.accent),
                ),
              ),
              body: s.timeUp ? _TimeUp(sending: s.submitting) : _Question(key: ValueKey(s.question.id), state: s),
              bottomNavigationBar: BottomActionBar(
                leading: s.index == 0 || s.timeUp ? null : OutlinedButton(onPressed: s.submitting ? null : () => cubit.goTo(s.index - 1), child: const Text('Back')),
                child: s.isLast || s.timeUp
                    ? FilledButton(onPressed: s.submitting ? null : () => _submit(context), child: BusyLabel(busy: s.submitting, label: 'Submit answers'))
                    : FilledButton(onPressed: () => cubit.goTo(s.index + 1), child: const Text('Next')),
              ),
            ),
          );
        },
      );
}

class _Clock extends StatelessWidget {
  const _Clock({required this.left});
  final Duration left;

  @override
  Widget build(BuildContext context) {
    final low = left.inMinutes < 2;
    final c = low ? Theme.of(context).colorScheme.error : Palette.of(context).ink;
    final text = '${left.inMinutes}:${(left.inSeconds % 60).toString().padLeft(2, '0')}';
    return Center(
      child: Semantics(
        label: '${left.inMinutes} minutes left',
        excludeSemantics: true,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.timer_outlined, size: 18, color: c),
          const SizedBox(width: 4),
          Text(text, style: Theme.of(context).textTheme.titleSmall?.copyWith(color: c, fontFeatures: const [FontFeature.tabularFigures()])),
        ]),
      ),
    );
  }
}

class _TimeUp extends StatelessWidget {
  const _TimeUp({required this.sending});
  final bool sending;

  @override
  Widget build(BuildContext context) => EmptyView(
        icon: Icons.timer_off_outlined,
        title: "Time's up",
        message: sending ? 'Marking your answers.' : "Your answers haven't been sent yet. Check your internet and submit them now.",
      );
}

class _Question extends StatelessWidget {
  const _Question({super.key, required this.state});
  final ExamState state;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    final q = state.question;
    final cubit = context.read<ExamCubit>();
    final chosen = state.answers[q.id] ?? const <String>[];
    final hint = switch (q.type) {
      QuestionType.multi => 'Choose every answer that applies.',
      QuestionType.order => 'Use the arrows to put these in order, first at the top.',
      QuestionType.single => null,
    };
    return ListView(padding: const EdgeInsets.fromLTRB(Space.page, Space.xl, Space.page, Space.xxl), children: [
      Text(q.topic, style: t.bodySmall?.copyWith(color: p.accent, fontWeight: FontWeight.w700)),
      const SizedBox(height: Space.sm),
      Text(q.prompt, style: t.titleMedium?.copyWith(height: 1.4)),
      if (q.code != null) ...[const SizedBox(height: Space.lg), CodeBlock(q.code!)],
      const SizedBox(height: Space.lg),
      if (hint != null) ...[Text(hint, style: t.bodySmall?.copyWith(color: p.muted)), const SizedBox(height: Space.md)],
      if (q.type == QuestionType.order)
        for (final (i, id) in cubit.orderOf(q).indexed) ...[
          _OrderTile(no: i + 1, text: q.textOf(id), onUp: i == 0 ? null : () => cubit.move(i, -1), onDown: i == q.options.length - 1 ? null : () => cubit.move(i, 1)),
          const SizedBox(height: Space.sm),
        ]
      else
        for (final o in q.options) ...[
          _OptionTile(
            text: o.text,
            selected: chosen.contains(o.id),
            multi: q.type == QuestionType.multi,
            onTap: () {
              tick();
              cubit.choose(o.id);
            },
          ),
          const SizedBox(height: Space.sm),
        ],
    ]);
  }
}

/// Code in a question. Long lines scroll sideways instead of wrapping.
class CodeBlock extends StatelessWidget {
  const CodeBlock(this.code, {super.key});
  final String code;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        decoration: BoxDecoration(color: AppColors.deep, borderRadius: BorderRadius.circular(Radii.md)),
        clipBehavior: Clip.antiAlias,
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.all(Space.lg),
          child: Text(code, style: const TextStyle(fontFamily: 'monospace', fontSize: 13.5, height: 1.5, color: Color(0xFFE3EFE9))),
        ),
      );
}

class _OptionTile extends StatelessWidget {
  const _OptionTile({required this.text, required this.selected, required this.multi, required this.onTap});
  final String text;
  final bool selected;
  final bool multi;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final icon = multi
        ? (selected ? Icons.check_box_rounded : Icons.check_box_outline_blank_rounded)
        : (selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded);
    return Semantics(
      checked: selected,
      inMutuallyExclusiveGroup: !multi,
      child: Material(
        color: selected ? p.soft.withValues(alpha: 0.55) : p.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.md), side: BorderSide(color: selected ? p.accent : p.line, width: selected ? 1.6 : 1)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.md + 2),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(icon, size: 22, color: selected ? p.accent : p.faint),
              const SizedBox(width: Space.md),
              Expanded(child: Text(text, style: Theme.of(context).textTheme.bodyMedium?.copyWith(height: 1.45, color: p.ink))),
            ]),
          ),
        ),
      ),
    );
  }
}

class _OrderTile extends StatelessWidget {
  const _OrderTile({required this.no, required this.text, this.onUp, this.onDown});
  final int no;
  final String text;
  final VoidCallback? onUp;
  final VoidCallback? onDown;

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final t = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.only(left: Space.lg),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(Radii.md), border: Border.all(color: p.line)),
      child: Row(children: [
        Text('$no', style: t.titleSmall?.copyWith(color: p.accent)),
        const SizedBox(width: Space.md),
        Expanded(child: Padding(padding: const EdgeInsets.symmetric(vertical: Space.md), child: Text(text, style: t.bodyMedium?.copyWith(height: 1.4)))),
        IconButton(tooltip: 'Move up', onPressed: onUp, icon: const Icon(Icons.arrow_upward_rounded, size: 20)),
        IconButton(tooltip: 'Move down', onPressed: onDown, icon: const Icon(Icons.arrow_downward_rounded, size: 20)),
      ]),
    );
  }
}

class _ResultScreen extends StatelessWidget {
  const _ResultScreen({required this.state, required this.onSignIn, required this.onBadge});
  final ExamState state;
  final VoidCallback onSignIn;
  final ValueChanged<String> onBadge;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    final r = state.result!;
    final paper = state.paper!;
    final byId = {for (final q in paper.questions) q.id: q};
    final cubit = context.read<ExamCubit>();
    return Scaffold(
      appBar: AppBar(title: Text('${paper.levelName} test'), titleSpacing: 0),
      // Confetti sits outside the list, so scrolling back up can't play it again
      body: Column(children: [
        if (r.passed) const ConfettiOnShow(),
        Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.lg, Space.xxxl), children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(Space.xl),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(r.passed ? (r.distinction ? 'You passed with distinction' : 'You passed') : 'Not this time', style: t.headlineSmall),
              const SizedBox(height: 6),
              Text('${r.correct} of ${r.total} right, ${r.score}%. The pass mark is ${r.pass}%.', style: t.bodyMedium?.copyWith(color: p.muted)),
              const SizedBox(height: Space.lg),
              ScoreBar(score: r.score, pass: r.pass),
              const SizedBox(height: Space.xl),
              if (r.badge != null)
                SizedBox(width: double.infinity, child: FilledButton(onPressed: () => onBadge(r.badge!.id), child: const Text('View and share badge')))
              else if (r.claim != null) ...[
                Text('Sign in to save this result as a badge you can share.', style: t.bodyMedium),
                const SizedBox(height: Space.md),
                SizedBox(width: double.infinity, child: FilledButton(onPressed: state.submitting ? null : onSignIn, child: BusyLabel(busy: state.submitting, label: 'Sign in and save my badge'))),
              ] else ...[
                Text('Read the explanations below, then have another go.', style: t.bodyMedium),
                const SizedBox(height: Space.md),
                SizedBox(width: double.infinity, child: FilledButton(onPressed: cubit.start, child: const Text('Try again'))),
              ],
            ]),
          ),
        ),
        const SizedBox(height: Space.xl),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Text('Your answers', style: t.titleMedium)),
        const SizedBox(height: Space.md),
        for (final (i, a) in r.review.indexed)
          if (byId[a.id] case final ExamQuestion q) ...[_ReviewTile(no: i + 1, q: q, a: a), const SizedBox(height: Space.sm)],
      ])),
      ]),
    );
  }
}

class _ReviewTile extends StatelessWidget {
  const _ReviewTile({required this.no, required this.q, required this.a});
  final int no;
  final ExamQuestion q;
  final ExamReview a;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    final ordered = q.type == QuestionType.order;
    Widget answers(String label, List<String> ids) => Padding(
          padding: const EdgeInsets.only(bottom: Space.md),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: t.bodySmall?.copyWith(color: p.muted, fontWeight: FontWeight.w700)),
            const SizedBox(height: 2),
            if (ids.isEmpty) Text('No answer', style: t.bodyMedium),
            for (final (i, id) in ids.indexed) Text(ordered ? '${i + 1}. ${q.textOf(id)}' : q.textOf(id), style: t.bodyMedium?.copyWith(height: 1.45)),
          ]),
        );
    return Material(
      color: p.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.md), side: BorderSide(color: p.line)),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        shape: const Border(),
        leading: Icon(a.correct ? Icons.check_circle_rounded : Icons.cancel_rounded, color: a.correct ? AppColors.ok : Theme.of(context).colorScheme.error, semanticLabel: a.correct ? 'Right' : 'Wrong'),
        title: Text('$no. ${q.prompt}', maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
        childrenPadding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.lg),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(q.prompt, style: t.bodyMedium),
          const SizedBox(height: Space.md),
          if (q.code != null) ...[CodeBlock(q.code!), const SizedBox(height: Space.md)],
          if (!a.correct) answers('Your answer', a.given),
          answers('Right answer', a.answer),
          Text(a.explain, style: t.bodyMedium?.copyWith(height: 1.5)),
        ],
      ),
    );
  }
}
