import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:widgetry_academy/core/config/app_config.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/core/utils/link_launcher.dart';
import 'package:widgetry_academy/core/widgets/state_views.dart';
import 'package:widgetry_academy/features/auth/presentation/cubit/auth_cubit.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart' show friendlyError;
import 'package:widgetry_academy/features/exams/data/exams_repository.dart';
import 'package:widgetry_academy/features/exams/domain/exam.dart';

/// The three Flutter skill tests, with the student's best score and badge at each level.
class SkillTestsPage extends StatefulWidget {
  const SkillTestsPage({super.key});

  @override
  State<SkillTestsPage> createState() => _SkillTestsPageState();
}

class _SkillTestsPageState extends State<SkillTestsPage> {
  final ExamsRepository _repo = ApiExamsRepository(getIt<ApiClient>());
  ExamLevels? _levels;
  MyExams? _mine;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_error != null) setState(() => _error = null);
    final signedIn = context.read<AuthCubit>().state.isSignedIn;
    // Past results are extra: the tests still open if they don't load
    final mine = signedIn ? _repo.mine().then<MyExams?>((m) => m).catchError((Object _) => null) : Future<MyExams?>.value();
    try {
      final levels = await _repo.levels();
      final m = await mine;
      if (mounted) {
        setState(() {
          _levels = levels;
          _mine = signedIn ? (m ?? _mine) : null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = friendlyError(e));
    }
  }

  Future<void> _open(String level) async {
    await context.push('/skill-tests/$level');
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final levels = _levels;
    return BlocListener<AuthCubit, AuthState>(
      listenWhen: (a, b) => a.isSignedIn != b.isSignedIn,
      listener: (_, __) => _load(),
      child: Scaffold(
        appBar: AppBar(title: const Text('Flutter skill tests'), titleSpacing: 0),
        body: levels == null
            ? (_error == null ? const SkeletonList(count: 3, leading: false) : ErrorView(message: _error!, onRetry: _load))
            : RefreshIndicator(
                onRefresh: _load,
                child: SkillTestsView(
                  data: levels,
                  mine: _mine,
                  signedIn: context.watch<AuthCubit>().state.isSignedIn,
                  onStart: _open,
                  onSignIn: () => context.push('/sign-in'),
                  onBadge: (id) => getIt<LinkLauncher>().openExternal('${AppConfig.siteUrl}/badge.html?id=${Uri.encodeQueryComponent(id)}'),
                ),
              ),
      ),
    );
  }
}

class SkillTestsView extends StatelessWidget {
  const SkillTestsView({super.key, required this.data, this.mine, required this.signedIn, required this.onStart, required this.onSignIn, required this.onBadge});
  final ExamLevels data;
  final MyExams? mine;
  final bool signedIn;
  final ValueChanged<String> onStart;
  final VoidCallback onSignIn;
  final ValueChanged<String> onBadge;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    final my = mine ?? const MyExams();
    // The first level without a badge gets the filled button
    final next = data.levels.where((l) => my.badgeFor(l.id) == null).firstOrNull?.id;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(Space.lg, Space.sm, Space.lg, Space.xxxl),
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: Text('Free. Every answer is explained at the end, and you earn a badge you can share when you pass.', style: t.bodyMedium?.copyWith(color: p.muted)),
        ),
        const SizedBox(height: Space.lg),
        for (final l in data.levels) ...[
          _LevelCard(
            level: l,
            badge: my.badgeFor(l.id),
            best: my.best(l.id),
            left: my.leftToday(l.id, data.attemptsPerDay),
            primary: l.id == next,
            onStart: () => onStart(l.id),
            onBadge: onBadge,
          ),
          const SizedBox(height: Space.md),
        ],
        if (!signedIn)
          TextButton(onPressed: onSignIn, child: const Text('Sign in to save your results and badges', textAlign: TextAlign.center)),
      ],
    );
  }
}

class _LevelCard extends StatelessWidget {
  const _LevelCard({required this.level, required this.badge, required this.best, required this.left, required this.primary, required this.onStart, required this.onBadge});
  final ExamLevel level;
  final ExamBadge? badge;
  final int? best;
  final int left;
  final bool primary;
  final VoidCallback onStart;
  final ValueChanged<String> onBadge;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    final label = badge != null ? 'Beat your score' : best != null ? 'Try again' : 'Start test';
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(Space.lg),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(level.name, style: t.titleLarge)),
            if (badge != null) ...[
              Icon(Icons.verified_rounded, size: 18, color: p.accent),
              const SizedBox(width: 4),
              Text(badge!.distinction ? 'Passed with distinction' : 'Passed', style: t.bodySmall?.copyWith(color: p.accent, fontWeight: FontWeight.w700)),
            ],
          ]),
          const SizedBox(height: 2),
          Text(level.audience, style: t.bodyMedium?.copyWith(color: p.muted)),
          const SizedBox(height: Space.md),
          Text('${level.questions} questions, ${level.minutes} minutes. Pass mark ${level.pass}%.', style: t.bodyMedium),
          if (best != null) ...[
            const SizedBox(height: Space.md),
            ScoreBar(score: best!, pass: level.pass),
            const SizedBox(height: 6),
            Text('Your best: $best%', style: t.bodySmall?.copyWith(fontWeight: FontWeight.w600)),
          ],
          const SizedBox(height: Space.lg),
          if (left == 0)
            Text("You've used today's attempts. Try again tomorrow.", style: t.bodyMedium?.copyWith(fontWeight: FontWeight.w600))
          else
            SizedBox(
              width: double.infinity,
              child: primary ? FilledButton(onPressed: onStart, child: Text(label)) : OutlinedButton(onPressed: onStart, child: Text(label)),
            ),
          if (badge != null) ...[
            const SizedBox(height: Space.xs),
            SizedBox(width: double.infinity, child: TextButton(onPressed: () => onBadge(badge!.id), child: const Text('View and share badge'))),
          ],
        ]),
      ),
    );
  }
}

/// A score out of 100 with a mark where the pass line is.
class ScoreBar extends StatelessWidget {
  const ScoreBar({super.key, required this.score, required this.pass});
  final int score;
  final int pass;

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Semantics(
      label: 'Score $score percent, $pass percent needed to pass',
      child: SizedBox(
        height: 14,
        child: LayoutBuilder(
          builder: (_, c) => Stack(alignment: Alignment.centerLeft, children: [
            Container(height: 8, decoration: BoxDecoration(color: p.soft, borderRadius: BorderRadius.circular(4))),
            Container(width: c.maxWidth * score.clamp(0, 100) / 100, height: 8, decoration: BoxDecoration(color: score >= pass ? p.accent : AppColors.gold, borderRadius: BorderRadius.circular(4))),
            Positioned(left: c.maxWidth * pass.clamp(0, 100) / 100 - 1, top: 0, bottom: 0, child: Container(width: 2, color: p.ink)),
          ]),
        ),
      ),
    );
  }
}
