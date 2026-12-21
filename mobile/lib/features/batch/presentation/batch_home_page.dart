import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:widgetry_academy/core/config/app_config.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/core/utils/link_launcher.dart';
import 'package:widgetry_academy/core/widgets/state_views.dart';
import 'package:widgetry_academy/features/batch/data/batch_repository.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart';
import 'package:widgetry_academy/features/batch/presentation/certificates_card.dart';

/// The student's batch at a glance: progress, the next class, check-in and attendance.
class BatchHomePage extends StatefulWidget {
  const BatchHomePage({super.key});

  @override
  State<BatchHomePage> createState() => _BatchHomePageState();
}

class _BatchHomePageState extends State<BatchHomePage> {
  late Future<List<BatchSummary>> _batches = BatchRepository(getIt<ApiClient>()).mine();

  Future<void> _refresh() async {
    final next = BatchRepository(getIt<ApiClient>()).mine();
    setState(() {
      _batches = next;
    });
    await next;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My batch')),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: FutureBuilder<List<BatchSummary>>(
          future: _batches,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) {
              return ListView(children: [
                ErrorView(message: friendlyError(snap.error!), onRetry: _refresh),
              ]);
            }
            final batches = snap.data ?? const <BatchSummary>[];
            if (batches.isEmpty) {
              return ListView(children: const [
                EmptyView(
                  icon: Icons.groups_rounded,
                  title: 'No batch yet',
                  message: 'Once you are placed in a batch, your sessions, check-in and progress appear here.',
                ),
              ]);
            }
            return ListView(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
              children: [
                for (final b in batches) _BatchView(batch: b),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _BatchView extends StatelessWidget {
  const _BatchView({required this.batch});
  final BatchSummary batch;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final user = FirebaseAuth.instance.currentUser;
    final first = (user?.displayName ?? '').trim().split(RegExp(r'\s+')).first;
    final next = nextSession(batch.sessions);
    final nextMilestones = milestonesFor(attended: batch.attended, total: batch.total).where((m) => m.state == MilestoneState.next).toList();
    final milestone = nextMilestones.isEmpty ? null : nextMilestones.first;
    final streak = onTimeStreak(batch.sessions);

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SizedBox(height: 8),
      Text('${batch.course.isEmpty ? '' : '${batch.course} · '}${batch.title}', style: t.labelMedium?.copyWith(color: AppColors.muted)),
      const SizedBox(height: 4),
      Text(first.isEmpty ? 'Your progress' : 'Hi $first', style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 16),

      // Progress
      BatchCard(
        child: Row(children: [
          ProgressRing(fraction: batch.fraction, attended: batch.attended, total: batch.total),
          const SizedBox(width: 18),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(_progressLine(batch), style: t.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              Text(
                batch.total - batch.attended > 0 ? '${batch.total - batch.attended} sessions left. Attend all ${batch.total} to earn your certificate.' : 'All sessions attended. Well done!',
                style: t.bodySmall?.copyWith(color: AppColors.muted),
              ),
              if (streak > 1) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(color: AppColors.soft, borderRadius: BorderRadius.circular(20)),
                  child: Text('$streak on time in a row', style: t.labelMedium?.copyWith(color: AppColors.green, fontWeight: FontWeight.w700)),
                ),
              ],
            ]),
          ),
        ]),
      ),
      const SizedBox(height: 14),

      // Certificates appear here once earned
      const CertificatesCard(),

      // Next class and check-in
      if (next != null) _NextClass(batch: batch, session: next) else BatchCard(
        child: Text('No upcoming class right now. Your next session will appear here.', style: t.bodyMedium?.copyWith(color: AppColors.muted)),
      ),
      const SizedBox(height: 14),

      // Attendance
      Text('Your attendance', style: t.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
      const SizedBox(height: 10),
      BatchCard(child: AttendanceStrip(sessions: batch.sessions)),
      const SizedBox(height: 14),

      // Next milestone
      if (milestone != null)
        BatchCard(
          onTap: () => context.push('/batch/milestones'),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('NEXT MILESTONE', style: t.labelSmall?.copyWith(color: AppColors.muted, letterSpacing: 0.8, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text(milestone.title, style: t.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                Text(milestone.subtitle, style: t.bodySmall?.copyWith(color: AppColors.muted)),
              ]),
            ),
            const Icon(Icons.chevron_right_rounded, color: AppColors.green),
          ]),
        ),
    ]);
  }

  String _progressLine(BatchSummary b) {
    final pct = (b.fraction * 100).round();
    return b.total == 0 ? 'Sessions will appear here' : "You're $pct% through";
  }
}

class _NextClass extends StatelessWidget {
  const _NextClass({required this.batch, required this.session});
  final BatchSummary batch;
  final SessionItem session;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final when = session.startsAt;
    final today = when != null && _sameDay(when, DateTime.now());
    final whenText = when == null ? 'Time to be confirmed' : DateFormat('EEE, d MMM · h:mm a').format(when);
    final opensText = when == null ? null : 'Check-in opens 15 minutes before class';
    final meet = batch.meetingLink;

    return BatchCard(
      dark: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${today ? 'TODAY' : 'NEXT'} · SESSION ${session.no}',
            style: t.labelSmall?.copyWith(color: AppColors.greenBright, letterSpacing: 0.8, fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        Text(whenText, style: t.titleLarge?.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
        if (!session.checkinOpen && opensText != null) ...[
          const SizedBox(height: 4),
          Text(opensText, style: t.bodySmall?.copyWith(color: AppColors.deepMuted)),
        ],
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: session.checkinOpen ? AppColors.greenBright : AppColors.deep2,
              foregroundColor: session.checkinOpen ? AppColors.deep : AppColors.deepMuted,
              minimumSize: const Size.fromHeight(48),
            ),
            onPressed: session.checkinOpen ? () => context.push('/batch/check-in/${batch.id}/${session.id}') : null,
            child: Text(session.checkinOpen ? 'Check in to class' : 'Check-in not open yet'),
          ),
        ),
        if (meet != null && meet.isNotEmpty) ...[
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: AppColors.deepMuted), minimumSize: const Size.fromHeight(44)),
              onPressed: () => getIt<LinkLauncher>().openExternal(meet),
              icon: const Icon(Icons.videocam_rounded, size: 18),
              label: const Text("Join today's class"),
            ),
          ),
        ],
      ]),
    );
  }

  static bool _sameDay(DateTime a, DateTime b) => a.year == b.year && a.month == b.month && a.day == b.day;
}
