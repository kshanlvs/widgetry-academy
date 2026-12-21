import 'dart:io';

import 'package:flutter/material.dart';
import 'package:in_app_update/in_app_update.dart';
import 'package:widgetry_academy/core/router/app_router.dart';

/// Asks Google Play whether a newer version of the app is out, and offers it in a dialog.
///
/// Works only for installs from Google Play (internal, closed or production track). Debug builds,
/// sideloaded APKs and iOS are skipped silently. Checked once per app start.
class AppUpdate {
  AppUpdate._();

  static bool _checked = false;

  static Future<void> checkOnLaunch() async {
    if (_checked || !Platform.isAndroid) return;
    _checked = true;
    try {
      final info = await InAppUpdate.checkForUpdate();
      if (info.updateAvailability != UpdateAvailability.updateAvailable) return;
      final context = AppRouter.rootKey.currentContext;
      if (context == null || !context.mounted) return;

      final wantsUpdate = await showDialog<bool>(
        context: context,
        barrierDismissible: true,
        builder: (ctx) => AlertDialog(
          title: const Text('Update available'),
          content: const Text('A newer version of Widgetry Academy is ready. Update now for the latest features and fixes.'),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Later')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Update')),
          ],
        ),
      );
      if (wantsUpdate != true) return;

      if (info.immediateUpdateAllowed && info.updatePriority >= 4) {
        // Marked urgent in Play Console: Play's full-screen update, the app waits for it to finish.
        await InAppUpdate.performImmediateUpdate();
      } else if (info.flexibleUpdateAllowed) {
        // Downloads in the background; installs when the user is done.
        await InAppUpdate.startFlexibleUpdate();
        await InAppUpdate.completeFlexibleUpdate();
      } else if (info.immediateUpdateAllowed) {
        await InAppUpdate.performImmediateUpdate();
      }
    } catch (_) {
      // Not installed from Google Play, or Play is unavailable: nothing to show.
    }
  }
}
