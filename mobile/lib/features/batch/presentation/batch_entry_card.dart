import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart';

/// Shown at the top of the Courses tab for students in a batch.
class BatchEntryCard extends StatelessWidget {
  const BatchEntryCard({super.key, required this.batch});
  final BatchSummary batch;

  @override
  Widget build(BuildContext context) {
    final b = batch;
    final next = nextSession(b.sessions);
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
      child: BatchCard(
        dark: true,
        onTap: () => context.push('/batch'),
        child: Row(children: [
          const Icon(Icons.groups_rounded, color: AppColors.greenBright),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('My batch · ${b.attended}/${b.total} sessions', style: t.titleSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w700)),
              const SizedBox(height: 2),
              Text(
                next == null ? b.title : 'Next: session ${next.no}${next.checkinOpen ? ' · check-in open' : ''}',
                style: t.bodySmall?.copyWith(color: AppColors.deepMuted),
              ),
            ]),
          ),
          const Icon(Icons.chevron_right_rounded, color: AppColors.deepMuted),
        ]),
      ),
    );
  }
}
