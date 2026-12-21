// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'candidate_model.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

CandidateModel _$CandidateModelFromJson(
  Map<String, dynamic> json,
) => CandidateModel(
  id: json['id'] as String,
  fullName: json['fullName'] as String,
  email: json['email'] as String,
  phone: json['phone'] as String?,
  headline: json['headline'] as String,
  currentCompany: json['currentCompany'] as String?,
  experienceYears: (json['experienceYears'] as num?)?.toDouble() ?? 0,
  city: json['city'] as String?,
  categories:
      (json['categories'] as List<dynamic>?)
          ?.map((e) => e as String)
          .toList() ??
      const ['flutter'],
  workModes:
      (json['workModes'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
  jobTypes:
      (json['jobTypes'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
  noticePeriod: json['noticePeriod'] as String?,
  expectedSalaryLpa: (json['expectedSalaryLpa'] as num?)?.toDouble(),
  githubUrl: json['githubUrl'] as String?,
  linkedinUrl: json['linkedinUrl'] as String?,
  portfolioUrl: json['portfolioUrl'] as String?,
  apps:
      (json['apps'] as List<dynamic>?)
          ?.map((e) => AppItemModel.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  experience:
      (json['experience'] as List<dynamic>?)
          ?.map((e) => WorkItemModel.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  education:
      (json['education'] as List<dynamic>?)
          ?.map((e) => EduItemModel.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  certifications:
      (json['certifications'] as List<dynamic>?)
          ?.map((e) => CertItemModel.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  about: json['about'] as String?,
  skills:
      (json['skills'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
  openToWork: json['openToWork'] as bool? ?? true,
  hiddenCompanies: json['hiddenCompanies'] as String?,
  verification: json['verification'] as String? ?? 'self',
  photo: json['photo'] as String?,
  resumeSettings: json['resumeSettings'] == null
      ? null
      : ResumeSettingsModel.fromJson(
          json['resumeSettings'] as Map<String, dynamic>,
        ),
  mockInterview: json['mockInterview'] as Map<String, dynamic>?,
  achievements:
      (json['achievements'] as List<dynamic>?)
          ?.map((e) => e as String)
          .toList() ??
      const [],
  languages:
      (json['languages'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
  talentNetwork: json['talentNetwork'] as bool? ?? false,
);

AppItemModel _$AppItemModelFromJson(Map<String, dynamic> json) => AppItemModel(
  name: json['name'] as String,
  url: json['url'] as String?,
  role: json['role'] as String?,
  about: json['about'] as String?,
);

WorkItemModel _$WorkItemModelFromJson(Map<String, dynamic> json) =>
    WorkItemModel(
      company: json['company'] as String,
      role: json['role'] as String,
      start: json['start'] as String,
      end: json['end'] as String?,
      points: json['points'] as String?,
    );

EduItemModel _$EduItemModelFromJson(Map<String, dynamic> json) => EduItemModel(
  degree: json['degree'] as String,
  institute: json['institute'] as String,
  year: (json['year'] as num?)?.toInt(),
  score: json['score'] as String?,
);

CertItemModel _$CertItemModelFromJson(Map<String, dynamic> json) =>
    CertItemModel(
      name: json['name'] as String,
      issuer: json['issuer'] as String?,
      year: (json['year'] as num?)?.toInt(),
    );

ResumeSettingsModel _$ResumeSettingsModelFromJson(Map<String, dynamic> json) =>
    ResumeSettingsModel(
      template: json['template'] as String? ?? 'modern',
      accent: json['accent'] as String? ?? 'green',
      title: json['title'] as String?,
      showPhoto: json['showPhoto'] as bool? ?? false,
      hide:
          (json['hide'] as List<dynamic>?)?.map((e) => e as String).toList() ??
          const [],
      density: json['density'] as String? ?? 'normal',
    );

Map<String, dynamic> _$ResumeSettingsModelToJson(
  ResumeSettingsModel instance,
) => <String, dynamic>{
  'template': instance.template,
  'accent': instance.accent,
  'title': ?instance.title,
  'showPhoto': instance.showPhoto,
  'hide': instance.hide,
  'density': instance.density,
};
