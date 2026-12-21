/// A certificate the signed-in student has earned, from GET /me/certificates.
class CertificateItem {
  const CertificateItem({
    required this.id,
    required this.name,
    required this.course,
    required this.batchTitle,
    required this.startDate,
    required this.endDate,
    required this.issuedAt,
    required this.status,
    required this.authentic,
    required this.verifyUrl,
    required this.pdfPath,
  });

  final String id;
  final String name;
  final String course;
  final String batchTitle;
  final String startDate;
  final String endDate;
  final DateTime? issuedAt;
  final String status;
  final bool authentic;
  final String verifyUrl;
  final String pdfPath;

  bool get isValid => status == 'valid' && authentic;

  factory CertificateItem.fromJson(Map<String, dynamic> j) => CertificateItem(
        id: '${j['id'] ?? ''}',
        name: '${j['name'] ?? ''}',
        course: '${j['course'] ?? ''}',
        batchTitle: '${j['batchTitle'] ?? ''}',
        startDate: '${j['startDate'] ?? ''}',
        endDate: '${j['endDate'] ?? ''}',
        issuedAt: DateTime.tryParse('${j['issuedAt'] ?? ''}'),
        status: '${j['status'] ?? 'valid'}',
        authentic: j['authentic'] != false,
        verifyUrl: '${j['verifyUrl'] ?? ''}',
        pdfPath: '${j['pdfPath'] ?? ''}',
      );
}
