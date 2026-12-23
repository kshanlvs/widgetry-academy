import 'dart:math';

import 'package:flutter/material.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';

/// Drops one short burst of confetti over the screen when it first appears. Takes no space, never blocks taps,
/// and does nothing for people who turned animations off on their phone.
class ConfettiOnShow extends StatefulWidget {
  const ConfettiOnShow({super.key});

  @override
  State<ConfettiOnShow> createState() => _ConfettiOnShowState();
}

class _ConfettiOnShowState extends State<ConfettiOnShow> {
  OverlayEntry? _entry;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || MediaQuery.disableAnimationsOf(context)) return;
      _entry = OverlayEntry(builder: (_) => Positioned.fill(child: IgnorePointer(child: ExcludeSemantics(child: ConfettiBurst(onDone: _remove)))));
      Overlay.of(context, rootOverlay: true).insert(_entry!);
    });
  }

  void _remove() {
    _entry?.remove();
    _entry?.dispose();
    _entry = null;
  }

  @override
  void dispose() {
    // The overlay can't change while the tree is being taken down
    final e = _entry;
    _entry = null;
    if (e != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        e.remove();
        e.dispose();
      });
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}

class ConfettiBurst extends StatefulWidget {
  const ConfettiBurst({super.key, required this.onDone});
  final VoidCallback onDone;

  @override
  State<ConfettiBurst> createState() => _ConfettiBurstState();
}

class _ConfettiBurstState extends State<ConfettiBurst> with SingleTickerProviderStateMixin {
  static const _colors = [AppColors.gold, AppColors.greenBright, AppColors.green, Colors.white, Color(0xFFE8623D)];
  late final AnimationController _c;
  late final List<_Piece> _pieces;

  @override
  void initState() {
    super.initState();
    final r = Random();
    _pieces = [
      for (var i = 0; i < 90; i++)
        _Piece(
          left: i.isEven,
          speed: 0.55 + r.nextDouble() * 0.75,
          angle: (50 + r.nextDouble() * 32) * pi / 180,
          size: 6 + r.nextDouble() * 6,
          spin: (r.nextDouble() - 0.5) * 18,
          color: _colors[r.nextInt(_colors.length)],
        ),
    ];
    _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 2600))
      ..addStatusListener((s) {
        if (s == AnimationStatus.completed) widget.onDone();
      })
      ..forward();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => CustomPaint(painter: _ConfettiPainter(_c, _pieces), size: Size.infinite);
}

class _Piece {
  const _Piece({required this.left, required this.speed, required this.angle, required this.size, required this.spin, required this.color});

  /// Thrown from the lower left corner, otherwise from the lower right.
  final bool left;
  final double speed;
  final double angle;
  final double size;
  final double spin;
  final Color color;
}

class _ConfettiPainter extends CustomPainter {
  _ConfettiPainter(this.t, this.pieces) : super(repaint: t);
  final Animation<double> t;
  final List<_Piece> pieces;

  @override
  void paint(Canvas canvas, Size size) {
    final s = t.value * 2.6;
    final fade = ((1 - t.value) / 0.25).clamp(0.0, 1.0);
    final paint = Paint();
    for (final p in pieces) {
      final v = p.speed * size.height;
      final dx = cos(p.angle) * v * s * 0.55;
      final x = p.left ? dx : size.width - dx;
      final y = size.height * 0.75 - sin(p.angle) * v * s + 0.5 * size.height * 1.1 * s * s;
      if (y > size.height + 20) continue;
      paint.color = p.color.withValues(alpha: fade);
      canvas
        ..save()
        ..translate(x, y)
        ..rotate(p.spin * s)
        ..drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset.zero, width: p.size, height: p.size * 0.6 * cos(p.spin * s * 0.7).abs() + 1), const Radius.circular(1.5)), paint)
        ..restore();
    }
  }

  @override
  bool shouldRepaint(_ConfettiPainter old) => false;
}
