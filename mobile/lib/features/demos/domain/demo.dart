/// A course people can book a demo of, from the course catalog (GET /courses).
class CatalogCourse {
  const CatalogCourse({required this.key, required this.slug, required this.name, this.runsBatches = false, this.demo = true});

  /// The key batches and demo requests use, e.g. "flutter-10-days".
  final String key;

  /// The course's page name, e.g. "flutter-in-10-days".
  final String slug;
  final String name;

  /// Taught in batches, so paid students are placed in one.
  final bool runsBatches;

  /// "Coming soon" listings can't be tried yet.
  final bool demo;

  factory CatalogCourse.fromJson(Map<String, dynamic> j) => CatalogCourse(
        key: '${j['key'] ?? ''}',
        slug: '${j['slug'] ?? ''}',
        name: '${j['shortTitle'] ?? j['title'] ?? ''}',
        runsBatches: j['runsBatches'] == true,
        demo: j['kind'] != 'listing',
      );

  /// Shown when the catalog can't be loaded, so a demo can still be booked.
  static const fallback = [
    CatalogCourse(key: 'flutter-10-days', slug: 'flutter-in-10-days', name: 'Flutter in 10 Days'),
    CatalogCourse(key: 'bloc-crash-course', slug: 'bloc-crash-course', name: 'Bloc Crash Course'),
    CatalogCourse(key: 'flutter-clean-architecture', slug: 'flutter-clean-architecture-course', name: 'Flutter, Bloc & Clean Architecture'),
  ];
}

/// The student's own demo request, from GET /me/demos.
class DemoBooking {
  const DemoBooking({required this.courseName, required this.status, this.scheduledAt, this.meetingLink});
  final String courseName;
  final String status;

  /// Null until the team confirms a time.
  final DateTime? scheduledAt;
  final String? meetingLink;

  /// Still to come: waiting for a time, or no more than an hour past its start.
  bool isUpcoming(DateTime now) => status == 'booked' && (scheduledAt == null || scheduledAt!.add(const Duration(hours: 1)).isAfter(now));

  factory DemoBooking.fromJson(Map<String, dynamic> j) {
    final link = '${j['meetingLink'] ?? ''}';
    return DemoBooking(
      courseName: '${j['courseName'] ?? ''}',
      status: '${j['status'] ?? ''}',
      scheduledAt: DateTime.tryParse('${j['scheduledAt'] ?? ''}')?.toLocal(),
      meetingLink: link.startsWith('https://') ? link : null,
    );
  }
}

/// A WhatsApp number with its country code. A 10-digit Indian mobile gets 91; other countries need a + and their code.
String? cleanWhatsApp(String v) {
  final d = v.replaceAll(RegExp(r'\D'), '');
  final m = RegExp(r'^(?:0|91)?([6-9]\d{9})$').firstMatch(d);
  if (m != null) return '91${m.group(1)}';
  return v.trimLeft().startsWith('+') && d.length >= 10 && d.length <= 15 ? d : null;
}
