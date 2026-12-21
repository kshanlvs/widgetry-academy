import 'package:flutter/material.dart';
import 'package:widgetry_academy/core/error/exceptions.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';

/// A short message for a failed request, using the server's own wording where it has one.
String friendlyError(Object e) {
  if (e is ServerException) return e.message;
  if (e is NetworkException) return e.message;
  return 'Something went wrong. Please try again.';
}

/// Circular progress: the share of sessions attended, with the count in the middle.
class ProgressRing extends StatelessWidget {
  const ProgressRing({super.key, required this.fraction, required this.attended, required this.total});
  final double fraction;
  final int attended;
  final int total;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 96,
      height: 96,
      child: Stack(alignment: Alignment.center, children: [
        SizedBox.expand(
          child: CircularProgressIndicator(
            value: fraction,
            strokeWidth: 9,
            strokeCap: StrokeCap.round,
            backgroundColor: AppColors.soft,
            valueColor: const AlwaysStoppedAnimation(AppColors.green),
          ),
        ),
        Column(mainAxisSize: MainAxisSize.min, children: [
          Text('$attended/$total', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800, color: AppColors.ink)),
          const Text('sessions', style: TextStyle(fontSize: 11, color: AppColors.muted)),
        ]),
      ]),
    );
  }
}

/// One circle per session: green present, gold late, red absent, grey for sessions still to come.
class AttendanceStrip extends StatelessWidget {
  const AttendanceStrip({super.key, required this.sessions});
  final List<SessionItem> sessions;

  static (Color, Color) _colors(SessionItem s) => switch (s.myAttendance) {
        'present' => (AppColors.green, Colors.white),
        'late' => (AppColors.gold, AppColors.goldInk),
        'absent' => (AppColors.bad, Colors.white),
        _ => (AppColors.soft, AppColors.muted),
      };

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final s in sessions)
          Semantics(
            label: 'Session ${s.no}: ${s.myAttendance ?? 'not recorded yet'}',
            child: Container(
              width: 36,
              height: 36,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: _colors(s).$1,
                shape: BoxShape.circle,
                border: s.cancelled ? Border.all(color: AppColors.line) : null,
              ),
              child: Text('${s.no}', style: t.labelLarge?.copyWith(color: _colors(s).$2, fontWeight: FontWeight.w700)),
            ),
          ),
      ]),
      const SizedBox(height: 10),
      const Wrap(spacing: 14, runSpacing: 4, children: [
        _Legend(color: AppColors.green, label: 'Present'),
        _Legend(color: AppColors.gold, label: 'Late'),
        _Legend(color: AppColors.bad, label: 'Absent'),
        _Legend(color: AppColors.soft, label: 'Upcoming'),
      ]),
    ]);
  }
}

class _Legend extends StatelessWidget {
  const _Legend({required this.color, required this.label});
  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
        const SizedBox(width: 6),
        Text(label, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
      ]);
}

/// The white rounded card used across the batch screens.
class BatchCard extends StatelessWidget {
  const BatchCard({super.key, required this.child, this.dark = false, this.onTap});
  final Widget child;
  final bool dark;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final box = Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: dark ? AppColors.deep : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: dark ? null : Border.all(color: AppColors.line),
      ),
      child: child,
    );
    if (onTap == null) return box;
    return Material(color: Colors.transparent, child: InkWell(borderRadius: BorderRadius.circular(16), onTap: onTap, child: box));
  }
}
