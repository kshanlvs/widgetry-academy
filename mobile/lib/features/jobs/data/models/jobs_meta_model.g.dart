// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'jobs_meta_model.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

JobsMetaModel _$JobsMetaModelFromJson(
  Map<String, dynamic> json,
) => JobsMetaModel(
  liveJobs: (json['liveJobs'] as num?)?.toInt() ?? 0,
  categories:
      (json['categories'] as List<dynamic>?)
          ?.map((e) => CategoryModel.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  cities:
      (json['cities'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
  skills:
      (json['skills'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
);

CategoryModel _$CategoryModelFromJson(Map<String, dynamic> json) =>
    CategoryModel(
      slug: json['slug'] as String,
      name: json['name'] as String,
      liveJobs: (json['liveJobs'] as num?)?.toInt() ?? 0,
      suggestedSkills:
          (json['suggestedSkills'] as List<dynamic>?)
              ?.map((e) => e as String)
              .toList() ??
          const [],
    );
