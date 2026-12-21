import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/core/utils/link_launcher.dart';
import 'package:widgetry_academy/core/widgets/state_views.dart';
import 'package:widgetry_academy/features/batch/data/batch_repository.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart';

/// Check in to one session with the 6-digit code the mentor shows in class.
class CheckInPage extends StatefulWidget {
  const CheckInPage({super.key, required this.batchId, required this.sessionId});
  final int batchId;
  final int sessionId;

  @override
  State<CheckInPage> createState() => _CheckInPageState();
}

class _CheckInPageState extends State<CheckInPage> {
  final _repo = BatchRepository(getIt<ApiClient>());
  final _code = TextEditingController();
  late Future<(BatchSummary, SessionItem)?> _session = _load();

  bool _sending = false;
  String? _error;
  String? _result; // 'present' or 'late' once checked in
  DateTime? _checkedInAt;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<(BatchSummary, SessionItem)?> _load() async {
    final batches = await _repo.mine();
    for (final b in batches) {
      if (b.id != widget.batchId) continue;
      for (final s in b.sessions) {
        if (s.id == widget.sessionId) return (b, s);
      }
    }
    return null;
  }

  Future<void> _submit() async {
    final code = _code.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _error = 'Enter the 6-digit code from your mentor.');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final status = await _repo.checkIn(batchId: widget.batchId, sessionId: widget.sessionId, code: code);
      if (!mounted) return;
      setState(() {
        _result = status;
        _checkedInAt = DateTime.now();
        _sending = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = friendlyError(e);
        _sending = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(icon: const Icon(Icons.arrow_back_rounded), tooltip: 'Back', onPressed: () => context.pop()),
        title: const Text('Check in'),
      ),
      body: FutureBuilder<(BatchSummary, SessionItem)?>(
        future: _session,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) return ErrorView(message: friendlyError(snap.error!), onRetry: () => setState(() => _session = _load()));
          final found = snap.data;
          if (found == null) {
            return const EmptyView(icon: Icons.event_busy_rounded, title: 'This session is not available', message: 'It may have been cancelled or moved.');
          }
          return _body(found.$1, found.$2);
        },
      ),
    );
  }

  Widget _body(BatchSummary batch, SessionItem session) {
    final t = Theme.of(context).textTheme;
    final when = session.startsAt == null ? 'Time to be confirmed' : DateFormat('EEE, d MMM · h:mm a').format(session.startsAt!);
    final alreadyDone = session.checkedIn || _result != null;
    final status = _result ?? session.myAttendance;

    return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: [
      Text('Session ${session.no} · ${batch.title}', style: t.labelMedium?.copyWith(color: AppColors.muted)),
      const SizedBox(height: 4),
      Text(when, style: t.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 18),

      if (alreadyDone)
        BatchCard(
          child: Column(children: [
            Container(
              width: 120,
              height: 120,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: AppColors.green, shape: BoxShape.circle, border: Border.all(color: AppColors.soft, width: 8)),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.check_rounded, color: Colors.white, size: 36),
                Text('Checked in', style: t.labelLarge?.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
                if (_checkedInAt != null) Text(DateFormat('h:mm a').format(_checkedInAt!), style: t.labelSmall?.copyWith(color: Colors.white)),
              ]),
            ),
            const SizedBox(height: 14),
            Text(
              status == 'late' ? 'You checked in after the start. Your mentor will confirm it.' : "You're on time. Your attendance is saved for this session.",
              textAlign: TextAlign.center,
              style: t.bodyMedium?.copyWith(color: AppColors.muted),
            ),
          ]),
        )
      else if (!session.checkinOpen)
        BatchCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(session.cancelled ? 'This session was cancelled' : 'Check-in is not open yet', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            Text(
              session.cancelled ? 'It will not count towards your attendance.' : 'Check-in opens 15 minutes before class. Come back then and enter the code from your mentor.',
              style: t.bodyMedium?.copyWith(color: AppColors.muted),
            ),
          ]),
        )
      else
        BatchCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Enter today\'s code', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text('Your mentor shows a 6-digit code in class.', style: t.bodySmall?.copyWith(color: AppColors.muted)),
            const SizedBox(height: 16),
            TextField(
              controller: _code,
              autofocus: true,
              keyboardType: TextInputType.number,
              textAlign: TextAlign.center,
              maxLength: 6,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              autofillHints: const [AutofillHints.oneTimeCode],
              style: t.headlineSmall?.copyWith(letterSpacing: 10, fontWeight: FontWeight.w800),
              decoration: const InputDecoration(counterText: '', hintText: '000000', border: OutlineInputBorder()),
              onSubmitted: (_) => _submit(),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: t.bodySmall?.copyWith(color: AppColors.bad)),
            ],
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                onPressed: _sending ? null : _submit,
                child: _sending
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Check in'),
              ),
            ),
          ]),
        ),

      if (session.checkinOpen && batch.meetingLink != null) ...[
        const SizedBox(height: 14),
        BatchCard(
          dark: true,
          child: Row(children: [
            Expanded(
              child: Text("Join today's class", style: t.titleSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w700)),
            ),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.greenBright, foregroundColor: AppColors.deep),
              onPressed: () => getIt<LinkLauncher>().openExternal(batch.meetingLink!),
              child: const Text('Join'),
            ),
          ]),
        ),
      ],
    ]);
  }
}
