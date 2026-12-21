import 'package:flutter_test/flutter_test.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';

SessionItem s(int no, {String? att, DateTime? at, bool open = false, String state = 'upcoming'}) => SessionItem(
      id: no,
      no: no,
      startsAt: at,
      state: state,
      myAttendance: att,
      checkinOpen: open,
    );

void main() {
  group('milestonesFor', () {
    test('nothing attended: first step is next, the rest are locked', () {
      final m = milestonesFor(attended: 0, total: 10);
      expect(m.map((x) => x.state).toList(), [MilestoneState.next, MilestoneState.locked, MilestoneState.locked, MilestoneState.locked]);
      expect(m.map((x) => x.target).toList(), [1, 5, 8, 10]);
    });

    test('six attended: first step and halfway done, finisher is next', () {
      final m = milestonesFor(attended: 6, total: 10);
      expect(m[0].state, MilestoneState.done);
      expect(m[1].state, MilestoneState.done);
      expect(m[2].state, MilestoneState.next);
      expect(m[3].state, MilestoneState.locked);
      expect(m[2].progress, closeTo(6 / 8, 0.0001));
    });

    test('all attended: every milestone is done', () {
      expect(milestonesFor(attended: 10, total: 10).every((x) => x.state == MilestoneState.done), isTrue);
    });

    test('progress never goes above 1', () {
      expect(milestonesFor(attended: 9, total: 10)[0].progress, 1);
    });
  });

  group('onTimeStreak', () {
    test('counts present check-ins back from the latest one', () {
      final list = [s(1, att: 'present'), s(2, att: 'late'), s(3, att: 'present'), s(4, att: 'present'), s(5, att: 'present')];
      expect(onTimeStreak(list), 3);
    });

    test('a late check-in ends the streak', () {
      expect(onTimeStreak([s(1, att: 'present'), s(2, att: 'late')]), 0);
    });

    test('unrecorded sessions are ignored', () {
      expect(onTimeStreak([s(1, att: 'present'), s(2), s(3)]), 1);
    });
  });

  group('nextSession', () {
    test('prefers a session whose check-in is open', () {
      final now = DateTime(2026, 12, 27, 18, 50);
      final list = [s(7, at: DateTime(2026, 12, 27, 19), open: true), s(8, at: DateTime(2027, 1, 3, 19))];
      expect(nextSession(list, now: now)?.no, 7);
    });

    test('otherwise the next future session with nothing recorded', () {
      final now = DateTime(2026, 12, 20, 10);
      final list = [s(6, att: 'present', at: DateTime(2026, 12, 19, 19)), s(7, at: DateTime(2026, 12, 27, 19)), s(8, at: DateTime(2027, 1, 3, 19))];
      expect(nextSession(list, now: now)?.no, 7);
    });

    test('cancelled sessions are skipped', () {
      final now = DateTime(2026, 12, 20, 10);
      final list = [s(7, at: DateTime(2026, 12, 27, 19), state: 'cancelled'), s(8, at: DateTime(2027, 1, 3, 19))];
      expect(nextSession(list, now: now)?.no, 8);
    });
  });
}
