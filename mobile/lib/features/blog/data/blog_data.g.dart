// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'blog_data.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

BlogPostModel _$BlogPostModelFromJson(Map<String, dynamic> json) =>
    BlogPostModel(
      id: json['id'] as String,
      url: json['url'] as String,
      title: json['title'] as String,
      summary: json['summary'] as String? ?? '',
      datePublished: json['date_published'] as String?,
      tags:
          (json['tags'] as List<dynamic>?)?.map((e) => e as String).toList() ??
          const [],
      readingMinutes: (json['reading_minutes'] as num?)?.toInt(),
    );
