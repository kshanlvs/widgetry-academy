import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/features/demos/domain/demo.dart';

/// Free demo classes and the course catalog, from the Jobs API.
class DemosRepository {
  DemosRepository(this._api);
  final ApiClient _api;

  Future<List<CatalogCourse>> catalog() async {
    final j = await _api.get('/courses');
    return [for (final c in (j['items'] as List? ?? const []).whereType<Map<String, dynamic>>()) CatalogCourse.fromJson(c)];
  }

  /// Returns true when the same demo had already been asked for, and the first request was kept.
  Future<bool> book({required String name, required String phone, required String courseKey, String? time, String? email}) async {
    final j = await _api.post('/demos', body: {
      'name': name,
      'phone': phone,
      'course': courseKey,
      if (time != null) 'preferredTime': time,
      if (email != null) 'email': email,
    });
    return j['already'] == true;
  }

  Future<List<DemoBooking>> mine() async {
    final j = await _api.get('/me/demos');
    return [for (final d in (j['demos'] as List? ?? const []).whereType<Map<String, dynamic>>()) DemoBooking.fromJson(d)];
  }
}
