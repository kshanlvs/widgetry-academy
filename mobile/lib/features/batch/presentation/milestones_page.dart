import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/core/widgets/state_views.dart';
import 'package:widgetry_academy/features/batch/data/batch_repository.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart';

/// Milestones for the student's first batch: each one unlocks as sessions are attended.
class MilestonesPage extends StatefulWidget {
  const MilestonesPage({super.key});

  @override
  State<MilestonesPage> createState() => _MilestonesPageState();
}

class _MilestonesPageState extends State<MilestonesPage> {
  late Future<BatchSummary?> _batch = _load();

  Future<BatchSummary?> _load() async {
    final batches = await BatchRepository(getIt<ApiClient>()).mine();
    return batches.isEmpty ? null : batches.first;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Your journey')),
      body: FutureBuilder<BatchSummary?>(
        future: _batch,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) return ErrorView(message: friendlyError(snap.error!), onRetry: () => setState(() => _batch = _load()));
          final batch = snap.data;
          if (batch == null) return const EmptyView(icon: Icons.flag_rounded, title: 'No batch yet', message: 'Milestones start once you are in a batch.');
          return _Journey(batch: batch, onRefresh: () async {
            setState(() => _batch = _load());
            await _batch;
          });
        },
      ),
    );
  }
}

class _Journey extends StatelessWidget {
  const _Journey({required this.batch, required this.onRefresh});
  final BatchSummary batch;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final milestones = milestonesFor(attended: batch.attended, total: batch.total);
    final streak = onTimeStreak(batch.sessions);
    final next = nextSession(batch.sessions);
    final nextMilestone = milestones.where((m) => m.state == MilestoneState.next).toList();
    final toNext = nextMilestone.isEmpty ? 0 : nextMilestone.first.target - batch.attended;

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: [
        Text('Every session you attend moves you forward.', style: t.bodyMedium?.copyWith(color: AppColors.muted)),
        const SizedBox(height: 16),
        Row(children: [
          _Stat(value: '${batch.attended}', label: 'attended'),
          const SizedBox(width: 10),
          _Stat(value: '$streak', label: 'on-time streak'),
          const SizedBox(width: 10),
          _Stat(value: nextMilestone.isEmpty ? '–' : '$toNext', label: 'to next badge'),
        ]),
        const SizedBox(height: 18),
        for (final m in milestones) ...[
          _MilestoneTile(m: m),
          const SizedBox(height: 10),
        ],
        const SizedBox(height: 8),
        if (next != null)
          BatchCard(
            dark: true,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('COMING UP', style: t.labelSmall?.copyWith(color: AppColors.greenBright, letterSpacing: 0.8, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Text(
                nextMilestone.isEmpty ? 'All milestones reached' : 'Next: ${nextMilestone.first.title}',
                style: t.titleMedium?.copyWith(color: Colors.white, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 4),
              Text(
                next.startsAt == null
                    ? 'Session ${next.no}'
                    : 'Session ${next.no} · ${DateFormat('EEE, d MMM · h:mm a').format(next.startsAt!)}. Check in to earn it.',
                style: t.bodySmall?.copyWith(color: AppColors.deepMuted),
              ),
            ]),
          ),
        const SizedBox(height: 12),
        Text(
          'Certified also needs your practice tasks and demo day. Your certificate status is on the course page.',
          style: t.bodySmall?.copyWith(color: AppColors.muted),
        ),
      ]),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.value, required this.label});
  final String value;
  final String label;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Expanded(
      child: BatchCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(value, style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w800, color: AppColors.ink)),
          const SizedBox(height: 2),
          Text(label, style: t.labelSmall?.copyWith(color: AppColors.muted)),
        ]),
      ),
    );
  }
}

class _MilestoneTile extends StatelessWidget {
  const _MilestoneTile({required this.m});
  final Milestone m;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final done = m.state == MilestoneState.done;
    final next = m.state == MilestoneState.next;
    final locked = m.state == MilestoneState.locked;
    final iconColor = done ? Colors.white : (locked ? AppColors.muted : AppColors.green);
    final circle = done ? AppColors.green : AppColors.soft;

    return Semantics(
      label: '${m.title}: ${done ? 'done' : next ? 'next' : 'locked'}. ${m.subtitle}',
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: next ? AppColors.green : AppColors.line, width: next ? 1.5 : 1),
        ),
        child: Row(children: [
          Container(
            width: 44,
            height: 44,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: circle, shape: BoxShape.circle),
            child: Icon(done ? Icons.check_rounded : (locked ? Icons.lock_rounded : Icons.bolt_rounded), color: iconColor),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(m.title, style: t.titleSmall?.copyWith(fontWeight: FontWeight.w700, color: locked ? AppColors.muted : AppColors.ink)),
              const SizedBox(height: 2),
              Text(m.subtitle, style: t.bodySmall?.copyWith(color: AppColors.muted)),
              if (!done && !locked) ...[
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(value: m.progress, minHeight: 6, backgroundColor: AppColors.soft, valueColor: const AlwaysStoppedAnimation(AppColors.green)),
                ),
              ],
            ]),
          ),
          const SizedBox(width: 10),
          Text(
            done ? 'Done' : next ? 'Next' : 'Locked',
            style: t.labelMedium?.copyWith(color: done ? AppColors.green : (next ? AppColors.green : AppColors.muted), fontWeight: FontWeight.w700),
          ),
        ]),
      ),
    );
  }
}
