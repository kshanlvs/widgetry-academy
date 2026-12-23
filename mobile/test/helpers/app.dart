import 'package:flutter/material.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';

/// Wraps a widget for tests in the app's colours, without the brand fonts (they are downloaded at run time).
Widget testApp(Widget home, {bool dark = false}) => MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: AppColors.green, brightness: dark ? Brightness.dark : Brightness.light, primary: dark ? AppColors.greenBright : AppColors.green),
        scaffoldBackgroundColor: dark ? Palette.dark.bg : Palette.light.bg,
        extensions: [dark ? Palette.dark : Palette.light],
      ),
      home: home,
    );
