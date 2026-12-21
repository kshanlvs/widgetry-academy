import 'package:widgetry_academy/core/error/exceptions.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'dart:typed_data';

import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/batch/domain/certificate.dart';

/// Talks to the Jobs API for a student's batches and check-in.
class BatchRepository {
  BatchRepository(this._api);
  final ApiClient _api;

  Future<List<BatchSummary>> mine() async {
    final j = await _api.get('/me/batches');
    return [
      for (final b in (j['batches'] as List? ?? const []).whereType<Map<String, dynamic>>()) BatchSummary.fromJson(b),
    ];
  }

  /// Returns 'present' or 'late'. Throws a [ServerException] with the server's message for a wrong or expired code.
  Future<String> checkIn({required int batchId, required int sessionId, required String code}) async {
    final j = await _api.post('/me/batches/$batchId/sessions/$sessionId/checkin', body: {'code': code.trim()});
    return '${j['status'] ?? 'present'}';
  }

  /// The student's own certificates, newest first.
  Future<List<CertificateItem>> certificates() async {
    final j = await _api.get('/me/certificates');
    return [
      for (final c in (j['certificates'] as List? ?? const []).whereType<Map<String, dynamic>>()) CertificateItem.fromJson(c),
    ];
  }

  /// Downloads a certificate PDF. The server checks that it belongs to this student.
  Future<Uint8List> certificatePdf(String pdfPath) async => (await _api.getFile(pdfPath)).bytes;
}
