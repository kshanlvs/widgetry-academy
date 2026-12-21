import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:share_plus/share_plus.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/error/exceptions.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/features/batch/data/batch_repository.dart';
import 'package:widgetry_academy/features/batch/domain/certificate.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart';

/// Lists the student's certificates with download, share (PDF plus verify link) and copy-link actions.
/// Shows nothing when the student has no certificate yet.
class CertificatesCard extends StatefulWidget {
  const CertificatesCard({super.key});

  @override
  State<CertificatesCard> createState() => _CertificatesCardState();
}

class _CertificatesCardState extends State<CertificatesCard> {
  late final BatchRepository _repo = BatchRepository(getIt<ApiClient>());
  late Future<List<CertificateItem>> _future = _repo.certificates();
  String? _busyId;

  Future<void> _share(CertificateItem c) async {
    setState(() => _busyId = c.id);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final bytes = await _repo.certificatePdf(c.pdfPath);
      await Share.shareXFiles(
        [XFile.fromData(bytes, name: 'Widgetry-Certificate-${c.id}.pdf', mimeType: 'application/pdf')],
        subject: 'My certificate: ${c.batchTitle}',
        text: 'I completed ${c.batchTitle} at Widgetry Academy. Verify it here: ${c.verifyUrl}',
      );
    } on ServerException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    } catch (_) {
      messenger.showSnackBar(const SnackBar(content: Text("Couldn't download the certificate. Check your connection and try again.")));
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return FutureBuilder<List<CertificateItem>>(
      future: _future,
      builder: (context, snap) {
        final list = snap.data ?? const <CertificateItem>[];
        if (snap.connectionState != ConnectionState.done || list.isEmpty) return const SizedBox.shrink();
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const SizedBox(height: 14),
          Text('Your certificates', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          for (final c in list) ...[
            BatchCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(c.course.isEmpty ? c.batchTitle : c.course, style: t.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text(
                  c.issuedAt == null ? c.batchTitle : '${c.batchTitle} · issued ${DateFormat('d MMM yyyy').format(c.issuedAt!.toLocal())}',
                  style: t.bodySmall?.copyWith(color: AppColors.muted),
                ),
                if (!c.isValid) ...[
                  const SizedBox(height: 8),
                  Text('This certificate is not valid. Contact us for help.', style: t.bodySmall?.copyWith(color: AppColors.bad, fontWeight: FontWeight.w600)),
                ] else ...[
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _busyId != null ? null : () => _share(c),
                        icon: _busyId == c.id
                            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : const Icon(Icons.download_outlined, size: 18),
                        label: const Text('Download & share'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton(
                      tooltip: 'Copy verify link',
                      icon: const Icon(Icons.link, color: AppColors.green),
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: c.verifyUrl));
                        if (!context.mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Verify link copied')));
                      },
                    ),
                  ]),
                  const SizedBox(height: 4),
                  SelectableText(c.verifyUrl, style: t.labelSmall?.copyWith(color: AppColors.muted)),
                ],
              ]),
            ),
            const SizedBox(height: 10),
          ],
        ]);
      },
    );
  }
}
