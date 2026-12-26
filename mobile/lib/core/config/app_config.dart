/// App-wide settings. Change these in one place.
abstract final class AppConfig {
  static const String appName = 'Widgetry';
  static const String siteUrl = 'https://widgetryacademy.in';

  /// Optional: the OAuth *Web* client ID for native Google sign-in. Usually read automatically from google-services.json.
  static const String googleWebClientId = String.fromEnvironment('GOOGLE_WEB_CLIENT_ID');

  /// Which backend the app talks to. Set at build or run time, never in code:
  ///   production (default): flutter run / flutter build apk
  ///   staging:              flutter run --dart-define=APP_ENV=staging --dart-define=STAGING_API_BASE_URL=https://<staging-api>/api
  /// A local server can still be used with API_BASE_URL (it overrides everything else).
  /// Both environments use the same Firebase project, so only the API address changes.
  static const String appEnv = String.fromEnvironment('APP_ENV', defaultValue: 'production');
  static const String _apiOverride = String.fromEnvironment('API_BASE_URL');
  static const String _stagingApi = String.fromEnvironment('STAGING_API_BASE_URL');
  static const String _productionApi = 'https://api.widgetryacademy.in/api';

  static const bool isStaging = appEnv == 'staging';
  static const String environmentLabel = isStaging ? 'Staging' : 'Production';

  static const String apiBaseUrl = _apiOverride != ''
      ? _apiOverride
      : (isStaging ? _stagingApi : _productionApi);

  static const String blogFeedUrl = '$siteUrl/blog/feed.json';
  static const String privacyUrl = '$siteUrl/privacy.html';
  static const String termsUrl = '$siteUrl/jobs-terms.html';
  static const String contactUrl = '$siteUrl/contact.html';
  static const String postJobUrl = '$siteUrl/post-job.html';

  /// The employer area: log in, track, edit, renew or close posted jobs.
  static const String employerUrl = '$siteUrl/employer.html';
  static const String refundUrl = '$siteUrl/refund.html';
  static const String whatsappNumber = '918617692683';

  /// Shown on receipts (same as the website's contact and policy pages).
  static const String businessName = 'Widgetry Academy';
  static const String businessOwner = 'Kishan Kumar Sharma';
  static const String businessAddress = 'Kolkata, West Bengal, India';
  static const String businessEmail = 'kishantechdev@gmail.com';
  /// Widgetry Tutor (AI, /tutor). Hidden for now: set true to show it in the Courses tab and Settings.
  static const bool tutorEnabled = false;

  static const String udyam = 'UDYAM-WB-22-0009252';

  /// Setup guide students follow before Day 1.
  static const String flutterInstallUrl = 'https://docs.flutter.dev/get-started/install';

  static const Duration connectTimeout = Duration(seconds: 15);
  static const Duration receiveTimeout = Duration(seconds: 20);
}
