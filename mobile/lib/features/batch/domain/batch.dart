/// A student's batch, as the Jobs API returns it from GET /me/batches.
class BatchSummary {
  const BatchSummary({
    required this.id,
    required this.title,
    required this.course,
    required this.status,
    required this.mentorName,
    required this.meetingLink,
    required this.attended,
    required this.missed,
    required this.sessions,
  });

  final int id;
  final String title;
  final String course;
  final String status;
  final String? mentorName;
  final String? meetingLink;
  final int attended;
  final int missed;
  final List<SessionItem> sessions;

  bool get cancelled => status == 'cancelled';
  int get total => sessions.length;
  double get fraction => total == 0 ? 0 : (attended / total).clamp(0, 1).toDouble();

  factory BatchSummary.fromJson(Map<String, dynamic> j) {
    final att = (j['attendance'] as Map?) ?? const {};
    return BatchSummary(
      id: _int(j['id']),
      title: '${j['title'] ?? 'Batch'}',
      course: '${j['course'] ?? ''}',
      status: '${j['status'] ?? 'active'}',
      mentorName: _str(j['mentorName']),
      meetingLink: _str(j['meetingLink']),
      attended: _int(att['attended']),
      missed: _int(att['missed']),
      sessions: [
        for (final s in (j['sessions'] as List? ?? const []).whereType<Map<String, dynamic>>()) SessionItem.fromJson(s),
      ],
    );
  }
}

class SessionItem {
  const SessionItem({
    required this.id,
    required this.no,
    required this.startsAt,
    required this.state,
    required this.myAttendance,
    required this.checkinOpen,
  });

  final int id;
  final int no;
  final DateTime? startsAt;

  /// upcoming, not_recorded, held or cancelled (set by the server).
  final String state;

  /// present, late, absent, or null when nothing is recorded yet.
  final String? myAttendance;

  /// True inside the check-in window (15 minutes before start until 60 minutes after).
  final bool checkinOpen;

  bool get cancelled => state == 'cancelled';
  bool get checkedIn => myAttendance == 'present' || myAttendance == 'late';

  factory SessionItem.fromJson(Map<String, dynamic> j) => SessionItem(
        id: _int(j['id']),
        no: _int(j['no']),
        startsAt: DateTime.tryParse('${j['startsAt'] ?? ''}')?.toLocal(),
        state: '${j['state'] ?? 'upcoming'}',
        myAttendance: _str(j['myAttendance']),
        checkinOpen: j['checkinOpen'] == true,
      );
}

/// The session a student should look at next: one that's open for check-in, otherwise the next one that hasn't happened.
SessionItem? nextSession(List<SessionItem> sessions, {DateTime? now}) {
  final t = now ?? DateTime.now();
  final open = sessions.where((s) => s.checkinOpen).toList();
  if (open.isNotEmpty) return open.first;
  final upcoming = sessions
      .where((s) => !s.cancelled && s.myAttendance == null && s.startsAt != null && s.startsAt!.isAfter(t))
      .toList()
    ..sort((a, b) => a.startsAt!.compareTo(b.startsAt!));
  return upcoming.isEmpty ? null : upcoming.first;
}

/// Consecutive on-time check-ins, counted back from the latest recorded session.
int onTimeStreak(List<SessionItem> sessions) {
  final recorded = sessions.where((s) => s.myAttendance != null).toList();
  var n = 0;
  for (final s in recorded.reversed) {
    if (s.myAttendance != 'present') break;
    n++;
  }
  return n;
}

enum MilestoneState { done, next, locked }

class Milestone {
  const Milestone({required this.title, required this.subtitle, required this.target, required this.state, required this.progress});
  final String title;
  final String subtitle;
  final int target;
  final MilestoneState state;

  /// 0 to 1, how far the student has got towards [target].
  final double progress;
}

/// Milestones for a course with [total] sessions. Attendance counts present and late.
/// Certified also needs practice tasks and demo day; those aren't in this summary, so the screen says so.
List<Milestone> milestonesFor({required int attended, required int total}) {
  final halfway = (total / 2).ceil();
  final finisher = (total * 0.8).ceil();
  final specs = <(String, String, int)>[
    ('First step', 'Attend your first session', 1),
    ('Halfway', 'Attend $halfway sessions', halfway),
    ('Finisher', 'Attend $finisher sessions', finisher),
    ('Certified', 'Attend all $total sessions, finish practice tasks and demo day', total),
  ];
  var nextAssigned = false;
  return [
    for (final (title, subtitle, target) in specs)
      () {
        final done = target > 0 && attended >= target;
        final state = done ? MilestoneState.done : (nextAssigned ? MilestoneState.locked : MilestoneState.next);
        if (!done) nextAssigned = true;
        return Milestone(
          title: title,
          subtitle: subtitle,
          target: target,
          state: state,
          progress: target == 0 ? 0 : (attended / target).clamp(0, 1).toDouble(),
        );
      }(),
  ];
}

int _int(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;
String? _str(Object? v) => v == null || '$v'.isEmpty ? null : '$v';
