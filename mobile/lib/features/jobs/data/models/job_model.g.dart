// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'job_model.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

JobModel _$JobModelFromJson(Map<String, dynamic> json) => JobModel(
  id: json['id'] as String,
  title: json['title'] as String,
  category: json['category'] as String? ?? 'flutter',
  company: CompanyModel.fromJson(json['company'] as Map<String, dynamic>),
  type: json['type'] as String,
  mode: json['mode'] as String,
  level: json['level'] as String,
  city: json['city'] as String?,
  salary: json['salary'] == null
      ? null
      : SalaryModel.fromJson(json['salary'] as Map<String, dynamic>),
  skills:
      (json['skills'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
  featured: json['featured'] as bool? ?? false,
  postedAt: json['postedAt'] == null
      ? null
      : DateTime.parse(json['postedAt'] as String),
  expiresAt: json['expiresAt'] == null
      ? null
      : DateTime.parse(json['expiresAt'] as String),
  status: json['status'] as String?,
  description: json['description'] as String?,
  apply: json['apply'] == null
      ? null
      : ApplyModel.fromJson(json['apply'] as Map<String, dynamic>),
);

Map<String, dynamic> _$JobModelToJson(JobModel instance) => <String, dynamic>{
  'id': instance.id,
  'title': instance.title,
  'category': instance.category,
  'company': instance.company.toJson(),
  'type': instance.type,
  'mode': instance.mode,
  'level': instance.level,
  'city': ?instance.city,
  'salary': ?instance.salary?.toJson(),
  'skills': instance.skills,
  'featured': instance.featured,
  'postedAt': ?instance.postedAt?.toIso8601String(),
  'expiresAt': ?instance.expiresAt?.toIso8601String(),
  'status': ?instance.status,
  'description': ?instance.description,
  'apply': ?instance.apply?.toJson(),
};

CompanyModel _$CompanyModelFromJson(Map<String, dynamic> json) => CompanyModel(
  name: json['name'] as String,
  website: json['website'] as String?,
  verified: json['verified'] as bool? ?? false,
);

Map<String, dynamic> _$CompanyModelToJson(CompanyModel instance) =>
    <String, dynamic>{
      'name': instance.name,
      'website': ?instance.website,
      'verified': instance.verified,
    };

SalaryModel _$SalaryModelFromJson(Map<String, dynamic> json) => SalaryModel(
  min: (json['min'] as num?)?.toInt(),
  max: (json['max'] as num?)?.toInt(),
  period: json['period'] as String?,
);

Map<String, dynamic> _$SalaryModelToJson(SalaryModel instance) =>
    <String, dynamic>{
      'min': ?instance.min,
      'max': ?instance.max,
      'period': ?instance.period,
    };

ApplyModel _$ApplyModelFromJson(Map<String, dynamic> json) =>
    ApplyModel(url: json['url'] as String?, email: json['email'] as String?);

Map<String, dynamic> _$ApplyModelToJson(ApplyModel instance) =>
    <String, dynamic>{'url': ?instance.url, 'email': ?instance.email};
