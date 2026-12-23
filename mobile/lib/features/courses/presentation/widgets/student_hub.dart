import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/core/utils/link_launcher.dart';
import 'package:widgetry_academy/features/batch/data/batch_repository.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_entry_card.dart';
import 'package:widgetry_academy/features/courses/presentation/cubit/courses_cubit.dart';
import 'package:widgetry_academy/features/demos/data/demos_repository.dart';
import 'package:widgetry_academy/features/demos/domain/demo.dart';
import 'package:widgetry_academy/features/demos/presentation/demo_sheet.dart';
import 'package:widgetry_academy/features/payments/domain/payments.dart';

/// Paid courses taught in batches where the student hasn't been given a batch yet. Same rule as the website's dashboard.
List<EnrolledCourse> waitingForBatch(List<EnrolledCourse> courses, List<CatalogCourse> catalog, List<BatchSummary> batches) => [
      for (final c in courses)
        if (c.status == 'enrolled')
          if (catalog.where((k) => k.slug == c.slug).firstOrNull case final CatalogCourse k)
            if (k.runsBatches && !batches.any((b) => b.course == k.key && !b.cancelled)) c,
    ];

/// The top of the Courses tab: the student's batch, a batch still being arranged, their demo class,
/// and the two free things anyone can do (a skill test, a demo). Anything that doesn't load is left out.
class StudentHub extends StatefulWidget {
  const StudentHub({super.key});

  @override
  State<StudentHub> createState() => _StudentHubState();
}

class _StudentHubState extends State<StudentHub> {
  // Null means not loaded, so nothing is claimed about the student's batches when a request fails
  List<BatchSummary>? _batches;
  List<CatalogCourse>? _catalog;
  List<DemoBooking>? _demos;
  int _run = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final run = ++_run;
    if (!context.read<CoursesCubit>().state.signedIn) {
      if (mounted) setState(() => _batches = _demos = null);
      return;
    }
    final api = getIt<ApiClient>();
    final demos = DemosRepository(api);
    Future<T?> quiet<T>(Future<T> f) => f.then<T?>((v) => v).catchError((Object _) => null);
    final (b, c, d) = await (quiet(BatchRepository(api).mine()), quiet(demos.catalog()), quiet(demos.mine())).wait;
    if (!mounted || run != _run) return;
    setState(() {
      _batches = b;
      _catalog = c;
      _demos = d;
    });
  }

  @override
  Widget build(BuildContext context) => BlocConsumer<CoursesCubit, CoursesState>(
        // After signing in or out, paying, or pulling to refresh
        listenWhen: (a, b) => a.signedIn != b.signedIn || a.purchases != b.purchases || (a.loading && !b.loading),
        listener: (_, __) => _load(),
        buildWhen: (a, b) => a.purchases != b.purchases || a.signedIn != b.signedIn,
        builder: (context, s) {
          final batches = _batches, catalog = _catalog;
          return StudentHubView(
            batches: batches ?? const [],
            waiting: batches == null || catalog == null ? const [] : waitingForBatch(s.purchases?.courses ?? const [], catalog, batches),
            demo: _demos?.where((d) => d.isUpcoming(DateTime.now())).firstOrNull,
            onTests: () => context.push('/skill-tests'),
            onDemo: () async {
              if (await showDemoSheet(context) && mounted) await _load();
            },
            onJoinDemo: (link) => getIt<LinkLauncher>().openExternal(link),
          );
        },
      );
}

class StudentHubView extends StatelessWidget {
  const StudentHubView({super.key, this.batches = const [], this.waiting = const [], this.demo, required this.onTests, required this.onDemo, required this.onJoinDemo});
  final List<BatchSummary> batches;
  final List<EnrolledCourse> waiting;
  final DemoBooking? demo;
  final VoidCallback onTests;
  final VoidCallback onDemo;
  final ValueChanged<String> onJoinDemo;

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final d = demo;
    Widget tile(IconData icon, String title, String text, VoidCallback onTap) => Expanded(
          child: Material(
            color: p.surface,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.lg), side: BorderSide(color: p.line)),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.all(Space.lg),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(icon, color: p.accent, size: 24),
                  const SizedBox(height: Space.md),
                  Text(title, style: Theme.of(context).textTheme.titleSmall),
                  const SizedBox(height: 2),
                  Text(text, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: p.muted)),
                ]),
              ),
            ),
          ),
        );
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (batches.isNotEmpty) BatchEntryCard(batch: batches.first),
      for (final c in waiting)
        _HubCard(
          icon: Icons.event_available_rounded,
          title: "You're in. We're arranging your ${c.title} batch",
          text: "We'll add you to a batch and its dates will show here. Until then, see how much you already know.",
        ),
      if (d != null)
        _HubCard(
          icon: Icons.play_circle_outline_rounded,
          title: 'Your free demo of ${d.courseName}',
          text: d.scheduledAt == null ? "We've got your request. We'll confirm the time on WhatsApp." : DateFormat("EEE d MMM, h:mm a").format(d.scheduledAt!),
          action: d.meetingLink == null ? null : FilledButton(onPressed: () => onJoinDemo(d.meetingLink!), child: const Text('Join demo')),
        ),
      Padding(
        padding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.lg),
        child: IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            tile(Icons.fact_check_outlined, 'Test your skills', 'Free 15-question Flutter tests', onTests),
            if (d == null) ...[const SizedBox(width: Space.md), tile(Icons.play_circle_outline_rounded, 'Free demo class', 'Live online, no payment', onDemo)],
          ]),
        ),
      ),
    ]);
  }
}

class _HubCard extends StatelessWidget {
  const _HubCard({required this.icon, required this.title, required this.text, this.action});
  final IconData icon;
  final String title;
  final String text;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    return Container(
      margin: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.md),
      padding: const EdgeInsets.all(Space.lg),
      decoration: BoxDecoration(color: p.soft, borderRadius: BorderRadius.circular(Radii.lg)),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, color: p.accent),
        const SizedBox(width: Space.md),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: t.titleSmall),
            const SizedBox(height: 4),
            Text(text, style: t.bodyMedium?.copyWith(color: p.muted, height: 1.45)),
            if (action != null) ...[const SizedBox(height: Space.md), action!],
          ]),
        ),
      ]),
    );
  }
}
