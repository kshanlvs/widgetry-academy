import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:widgetry_academy/core/error/exceptions.dart';
import 'package:widgetry_academy/features/batch/domain/batch.dart';
import 'package:widgetry_academy/features/courses/presentation/widgets/student_hub.dart';
import 'package:widgetry_academy/features/demos/domain/demo.dart';
import 'package:widgetry_academy/features/demos/presentation/demo_sheet.dart';
import 'package:widgetry_academy/features/payments/domain/payments.dart';

import '../../helpers/app.dart';

void main() {
  test('WhatsApp numbers get their country code', () {
    expect(cleanWhatsApp('98765 43210'), '919876543210');
    expect(cleanWhatsApp('09876543210'), '919876543210');
    expect(cleanWhatsApp('+91 98765-43210'), '919876543210');
    expect(cleanWhatsApp('+1 415 555 2671'), '14155552671');
    expect(cleanWhatsApp('4155552671'), isNull);
    expect(cleanWhatsApp('12345'), isNull);
  });

  test('a demo shows until an hour after it starts', () {
    final now = DateTime(2026, 12, 23, 18);
    expect(const DemoBooking(courseName: 'Bloc', status: 'booked').isUpcoming(now), isTrue);
    expect(DemoBooking(courseName: 'Bloc', status: 'booked', scheduledAt: DateTime(2026, 12, 23, 17, 30)).isUpcoming(now), isTrue);
    expect(DemoBooking(courseName: 'Bloc', status: 'booked', scheduledAt: DateTime(2026, 12, 23, 16)).isUpcoming(now), isFalse);
    expect(const DemoBooking(courseName: 'Bloc', status: 'attended').isUpcoming(now), isFalse);
  });

  group('waiting for a batch', () {
    const catalog = [
      CatalogCourse(key: 'flutter-10-days', slug: 'flutter-in-10-days', name: 'Flutter in 10 Days', runsBatches: true),
      CatalogCourse(key: 'video', slug: 'video-course', name: 'Video course'),
    ];
    EnrolledCourse c(String slug, String status) => EnrolledCourse(kind: 'flagship', slug: slug, title: slug, status: status);
    BatchSummary b(String status) => BatchSummary.fromJson({'id': 1, 'title': 'B', 'course': 'flutter-10-days', 'status': status});

    test('paid, taught in batches, and not in one yet', () {
      expect(waitingForBatch([c('flutter-in-10-days', 'enrolled')], catalog, const []), hasLength(1));
      expect(waitingForBatch([c('flutter-in-10-days', 'enrolled')], catalog, [b('cancelled')]), hasLength(1));
      expect(waitingForBatch([c('flutter-in-10-days', 'enrolled')], catalog, [b('active')]), isEmpty);
      expect(waitingForBatch([c('flutter-in-10-days', 'booked')], catalog, const []), isEmpty);
      expect(waitingForBatch([c('video-course', 'enrolled')], catalog, const []), isEmpty);
    });
  });

  testWidgets('booking a demo', (tester) async {
    DemoRequest? sent;
    var fail = true;
    await tester.pumpWidget(testApp(Scaffold(
      body: DemoForm(
        slug: 'bloc-crash-course',
        name: 'Asha Roy',
        courses: () async => CatalogCourse.fallback,
        onBook: (r) async {
          if (fail) throw const ServerException('Too many requests.');
          sent = r;
          return false;
        },
        onWhatsApp: (_) {},
      ),
    )));
    await tester.pumpAndSettle();
    final book = find.text('Book my free demo');
    await tester.ensureVisible(book);
    await tester.tap(book);
    await tester.pumpAndSettle();
    expect(find.textContaining('Enter a 10-digit WhatsApp number'), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextFormField, 'WhatsApp number'), '9876543210');
    await tester.tap(find.text('Weekend morning'));
    await tester.ensureVisible(book);
    await tester.tap(book);
    await tester.pumpAndSettle();
    expect(find.text('Too many requests.'), findsOneWidget);

    fail = false;
    await tester.ensureVisible(book);
    await tester.tap(book);
    await tester.pumpAndSettle();
    expect(find.text('Your demo request is in'), findsOneWidget);
    expect((sent!.phone, sent!.course.key, sent!.time), ('919876543210', 'bloc-crash-course', 'Weekend morning'));
  });
}
