// GENERATED CODE - DO NOT MODIFY BY HAND
// dart format width=80

// **************************************************************************
// InjectableConfigGenerator
// **************************************************************************

// ignore_for_file: type=lint
// coverage:ignore-file

// ignore_for_file: no_leading_underscores_for_library_prefixes

import 'package:cloud_firestore/cloud_firestore.dart' as _i974;
import 'package:dio/dio.dart' as _i361;
import 'package:firebase_auth/firebase_auth.dart' as _i59;
import 'package:firebase_messaging/firebase_messaging.dart' as _i892;
import 'package:get_it/get_it.dart' as _i174;
import 'package:injectable/injectable.dart' as _i526;
import 'package:shared_preferences/shared_preferences.dart' as _i460;
import 'package:widgetry_academy/core/di/register_module.dart' as _i859;
import 'package:widgetry_academy/core/network/api_client.dart' as _i751;
import 'package:widgetry_academy/core/network/auth_interceptor.dart' as _i1034;
import 'package:widgetry_academy/core/notifications/push_service.dart' as _i820;
import 'package:widgetry_academy/core/router/app_router.dart' as _i986;
import 'package:widgetry_academy/core/utils/link_launcher.dart' as _i161;
import 'package:widgetry_academy/features/assistant/data/assistant_data.dart'
    as _i961;
import 'package:widgetry_academy/features/assistant/domain/assistant.dart'
    as _i527;
import 'package:widgetry_academy/features/assistant/presentation/assistant_cubit.dart'
    as _i28;
import 'package:widgetry_academy/features/auth/data/datasources/firebase_auth_data_source.dart'
    as _i349;
import 'package:widgetry_academy/features/auth/data/repositories/auth_repository_impl.dart'
    as _i801;
import 'package:widgetry_academy/features/auth/domain/repositories/auth_repository.dart'
    as _i291;
import 'package:widgetry_academy/features/auth/domain/usecases/auth_usecases.dart'
    as _i321;
import 'package:widgetry_academy/features/auth/presentation/cubit/auth_cubit.dart'
    as _i783;
import 'package:widgetry_academy/features/blog/data/blog_data.dart' as _i1042;
import 'package:widgetry_academy/features/blog/domain/blog.dart' as _i953;
import 'package:widgetry_academy/features/blog/presentation/blog_page.dart'
    as _i776;
import 'package:widgetry_academy/features/courses/data/datasources/courses_firestore_data_source.dart'
    as _i660;
import 'package:widgetry_academy/features/courses/data/repositories/courses_repository_impl.dart'
    as _i920;
import 'package:widgetry_academy/features/courses/domain/repositories/courses_repository.dart'
    as _i192;
import 'package:widgetry_academy/features/courses/domain/usecases/courses_usecases.dart'
    as _i1006;
import 'package:widgetry_academy/features/courses/presentation/cubit/courses_cubit.dart'
    as _i463;
import 'package:widgetry_academy/features/interviews/data/interviews_data.dart'
    as _i481;
import 'package:widgetry_academy/features/interviews/domain/interviews.dart'
    as _i1037;
import 'package:widgetry_academy/features/interviews/presentation/interviews_cubits.dart'
    as _i948;
import 'package:widgetry_academy/features/jobs/data/datasources/jobs_remote_data_source.dart'
    as _i573;
import 'package:widgetry_academy/features/jobs/data/datasources/saved_jobs_local_data_source.dart'
    as _i378;
import 'package:widgetry_academy/features/jobs/data/repositories/jobs_repository_impl.dart'
    as _i1053;
import 'package:widgetry_academy/features/jobs/domain/repositories/jobs_repository.dart'
    as _i716;
import 'package:widgetry_academy/features/jobs/domain/usecases/jobs_usecases.dart'
    as _i883;
import 'package:widgetry_academy/features/jobs/presentation/bloc/jobs_bloc.dart'
    as _i224;
import 'package:widgetry_academy/features/jobs/presentation/cubit/job_detail_cubit.dart'
    as _i561;
import 'package:widgetry_academy/features/jobs/presentation/cubit/saved_jobs_cubit.dart'
    as _i611;
import 'package:widgetry_academy/features/payments/data/payments_data.dart'
    as _i614;
import 'package:widgetry_academy/features/payments/data/receipt_pdf.dart'
    as _i602;
import 'package:widgetry_academy/features/payments/domain/payments.dart'
    as _i472;
import 'package:widgetry_academy/features/payments/presentation/checkout_cubit.dart'
    as _i957;
import 'package:widgetry_academy/features/payments/presentation/payments_page.dart'
    as _i1014;
import 'package:widgetry_academy/features/profile/data/datasources/profile_remote_data_source.dart'
    as _i909;
import 'package:widgetry_academy/features/profile/data/profile_draft_store.dart'
    as _i789;
import 'package:widgetry_academy/features/profile/data/repositories/profile_repository_impl.dart'
    as _i556;
import 'package:widgetry_academy/features/profile/domain/repositories/profile_repository.dart'
    as _i233;
import 'package:widgetry_academy/features/profile/domain/usecases/profile_usecases.dart'
    as _i757;
import 'package:widgetry_academy/features/profile/presentation/cubit/profile_cubit.dart'
    as _i311;
import 'package:widgetry_academy/features/resume/data/resume_data.dart'
    as _i778;
import 'package:widgetry_academy/features/resume/domain/resume.dart' as _i471;
import 'package:widgetry_academy/features/resume/presentation/guest_resume_page.dart'
    as _i279;
import 'package:widgetry_academy/features/resume/presentation/resume_cubit.dart'
    as _i680;
import 'package:widgetry_academy/features/tutor/data/tutor_data.dart' as _i384;
import 'package:widgetry_academy/features/tutor/domain/tutor.dart' as _i920;
import 'package:widgetry_academy/features/tutor/presentation/tutor_cubit.dart'
    as _i626;
import 'package:widgetry_academy/features/workshops/data/workshops_data.dart'
    as _i728;
import 'package:widgetry_academy/features/workshops/domain/workshops.dart'
    as _i179;
import 'package:widgetry_academy/features/workshops/presentation/workshops_cubits.dart'
    as _i768;

extension GetItInjectableX on _i174.GetIt {
  // initializes the registration of main-scope dependencies inside of GetIt
  Future<_i174.GetIt> init({
    String? environment,
    _i526.EnvironmentFilter? environmentFilter,
  }) async {
    final gh = _i526.GetItHelper(this, environment, environmentFilter);
    final registerModule = _$RegisterModule();
    await gh.factoryAsync<_i460.SharedPreferences>(
      () => registerModule.prefs,
      preResolve: true,
    );
    gh.lazySingleton<_i59.FirebaseAuth>(() => registerModule.firebaseAuth);
    gh.lazySingleton<_i974.FirebaseFirestore>(() => registerModule.firestore);
    gh.lazySingleton<_i892.FirebaseMessaging>(() => registerModule.messaging);
    gh.lazySingleton<_i527.AssistantRepository>(
      () => _i961.AssetAssistantRepository(),
    );
    gh.lazySingleton<_i472.PaymentGateway>(() => _i614.RazorpayGateway());
    gh.lazySingleton<_i660.CoursesDataSource>(
      () => _i660.CoursesFirestoreDataSource(
        gh<_i974.FirebaseFirestore>(),
        gh<_i59.FirebaseAuth>(),
      ),
    );
    gh.lazySingleton<_i472.StoreBilling>(() => _i614.PlayStoreBilling());
    gh.lazySingleton<_i472.ReceiptBuilder>(() => _i602.PdfReceiptBuilder());
    gh.lazySingleton<_i161.LinkLauncher>(() => _i161.UrlLinkLauncher());
    gh.lazySingleton<_i378.SavedJobsLocalDataSource>(
      () => _i378.SavedJobsLocalDataSourceImpl(gh<_i460.SharedPreferences>()),
    );
    gh.factory<_i527.LoadKnowledgeBase>(
      () => _i527.LoadKnowledgeBase(gh<_i527.AssistantRepository>()),
    );
    gh.lazySingleton<_i349.AuthDataSource>(
      () => _i349.FirebaseAuthDataSource(gh<_i59.FirebaseAuth>()),
    );
    gh.factory<_i28.AssistantCubit>(
      () => _i28.AssistantCubit(gh<_i527.LoadKnowledgeBase>()),
    );
    gh.lazySingleton<_i1034.AuthInterceptor>(
      () => _i1034.AuthInterceptor(gh<_i59.FirebaseAuth>()),
    );
    gh.lazySingleton<_i233.ProfileDraftStore>(
      () => _i789.PrefsProfileDraftStore(gh<_i460.SharedPreferences>()),
    );
    gh.lazySingleton<_i192.CoursesRepository>(
      () => _i920.CoursesRepositoryImpl(gh<_i660.CoursesDataSource>()),
    );
    gh.lazySingleton<_i361.Dio>(
      () => registerModule.dio(gh<_i1034.AuthInterceptor>()),
    );
    gh.factory<_i1006.GetCourses>(
      () => _i1006.GetCourses(gh<_i192.CoursesRepository>()),
    );
    gh.factory<_i1006.GetNextBatch>(
      () => _i1006.GetNextBatch(gh<_i192.CoursesRepository>()),
    );
    gh.factory<_i1006.GetMyRegistration>(
      () => _i1006.GetMyRegistration(gh<_i192.CoursesRepository>()),
    );
    gh.factory<_i1006.RegisterForCourse>(
      () => _i1006.RegisterForCourse(gh<_i192.CoursesRepository>()),
    );
    gh.lazySingleton<_i751.ApiClient>(() => _i751.ApiClient(gh<_i361.Dio>()));
    gh.lazySingleton<_i471.ResumeRepository>(
      () => _i778.ResumeRepositoryImpl(gh<_i751.ApiClient>()),
    );
    gh.lazySingleton<_i179.WorkshopsRepository>(
      () => _i728.WorkshopsRepositoryImpl(gh<_i751.ApiClient>()),
    );
    gh.lazySingleton<_i920.TutorRepository>(
      () => _i384.ApiTutorRepository(gh<_i751.ApiClient>()),
    );
    gh.lazySingleton<_i472.PaymentsRepository>(
      () => _i614.PaymentsRepositoryImpl(gh<_i751.ApiClient>()),
    );
    gh.factory<_i179.EnrolInWorkshop>(
      () => _i179.EnrolInWorkshop(
        gh<_i179.WorkshopsRepository>(),
        gh<_i472.PaymentGateway>(),
        gh<_i472.StoreBilling>(),
      ),
    );
    gh.lazySingleton<_i953.BlogRepository>(
      () => _i1042.BlogRepositoryImpl(gh<_i751.ApiClient>()),
    );
    gh.lazySingleton<_i909.ProfileRemoteDataSource>(
      () => _i909.ProfileRemoteDataSourceImpl(gh<_i751.ApiClient>()),
    );
    gh.factory<_i179.RecoverWorkshopPurchases>(
      () => _i179.RecoverWorkshopPurchases(
        gh<_i179.WorkshopsRepository>(),
        gh<_i472.StoreBilling>(),
      ),
    );
    gh.lazySingleton<_i1037.InterviewsRepository>(
      () => _i481.InterviewsRepositoryImpl(gh<_i751.ApiClient>()),
    );
    gh.lazySingleton<_i573.JobsRemoteDataSource>(
      () => _i573.JobsRemoteDataSourceImpl(gh<_i751.ApiClient>()),
    );
    gh.lazySingleton<_i233.ProfileRepository>(
      () => _i556.ProfileRepositoryImpl(gh<_i909.ProfileRemoteDataSource>()),
    );
    gh.lazySingleton<_i820.PushService>(
      () => _i820.PushService(
        gh<_i892.FirebaseMessaging>(),
        gh<_i751.ApiClient>(),
        gh<_i460.SharedPreferences>(),
      ),
    );
    gh.lazySingleton<_i716.JobsRepository>(
      () => _i1053.JobsRepositoryImpl(
        gh<_i573.JobsRemoteDataSource>(),
        gh<_i378.SavedJobsLocalDataSource>(),
      ),
    );
    gh.factory<_i472.GetPaymentHistory>(
      () => _i472.GetPaymentHistory(gh<_i472.PaymentsRepository>()),
    );
    gh.factory<_i472.GetPurchases>(
      () => _i472.GetPurchases(gh<_i472.PaymentsRepository>()),
    );
    gh.factory<_i472.GetPaymentOptions>(
      () => _i472.GetPaymentOptions(gh<_i472.PaymentsRepository>()),
    );
    gh.factory<_i883.GetJobsMeta>(
      () => _i883.GetJobsMeta(gh<_i716.JobsRepository>()),
    );
    gh.factory<_i883.SearchJobs>(
      () => _i883.SearchJobs(gh<_i716.JobsRepository>()),
    );
    gh.factory<_i883.GetJobDetail>(
      () => _i883.GetJobDetail(gh<_i716.JobsRepository>()),
    );
    gh.factory<_i883.ReportJob>(
      () => _i883.ReportJob(gh<_i716.JobsRepository>()),
    );
    gh.factory<_i883.GetSavedJobs>(
      () => _i883.GetSavedJobs(gh<_i716.JobsRepository>()),
    );
    gh.factory<_i883.IsJobSaved>(
      () => _i883.IsJobSaved(gh<_i716.JobsRepository>()),
    );
    gh.factory<_i883.ToggleSavedJob>(
      () => _i883.ToggleSavedJob(gh<_i716.JobsRepository>()),
    );
    gh.factory<_i953.GetBlogPosts>(
      () => _i953.GetBlogPosts(gh<_i953.BlogRepository>()),
    );
    gh.factory<_i471.RecoverResumePurchases>(
      () => _i471.RecoverResumePurchases(
        gh<_i471.ResumeRepository>(),
        gh<_i472.StoreBilling>(),
      ),
    );
    gh.factory<_i948.BookingCubit>(
      () => _i948.BookingCubit(gh<_i1037.InterviewsRepository>()),
    );
    gh.factory<_i948.InterviewerCubit>(
      () => _i948.InterviewerCubit(gh<_i1037.InterviewsRepository>()),
    );
    gh.factory<_i768.WorkshopCubit>(
      () => _i768.WorkshopCubit(
        gh<_i179.WorkshopsRepository>(),
        gh<_i179.EnrolInWorkshop>(),
        gh<_i179.RecoverWorkshopPurchases>(),
        gh<_i472.StoreBilling>(),
        gh<_i460.SharedPreferences>(),
      ),
    );
    gh.factory<_i1037.BookMockInterview>(
      () => _i1037.BookMockInterview(
        gh<_i1037.InterviewsRepository>(),
        gh<_i472.PaymentGateway>(),
      ),
    );
    gh.factory<_i626.TutorCubit>(
      () => _i626.TutorCubit(gh<_i920.TutorRepository>()),
    );
    gh.lazySingleton<_i291.AuthRepository>(
      () => _i801.AuthRepositoryImpl(
        gh<_i349.AuthDataSource>(),
        gh<_i751.ApiClient>(),
        gh<_i460.SharedPreferences>(),
      ),
    );
    gh.factory<_i471.GetResumePremium>(
      () => _i471.GetResumePremium(gh<_i471.ResumeRepository>()),
    );
    gh.factory<_i471.MakeResumePdf>(
      () => _i471.MakeResumePdf(gh<_i471.ResumeRepository>()),
    );
    gh.factory<_i471.MakeResumeWord>(
      () => _i471.MakeResumeWord(gh<_i471.ResumeRepository>()),
    );
    gh.factory<_i471.CheckResumeAts>(
      () => _i471.CheckResumeAts(gh<_i471.ResumeRepository>()),
    );
    gh.factory<_i471.ImportResume>(
      () => _i471.ImportResume(gh<_i471.ResumeRepository>()),
    );
    gh.factory<_i471.GetResumeVersions>(
      () => _i471.GetResumeVersions(gh<_i471.ResumeRepository>()),
    );
    gh.factory<_i471.RunResumeAi>(
      () => _i471.RunResumeAi(gh<_i471.ResumeRepository>()),
    );
    gh.factory<_i471.BuyResumePremium>(
      () => _i471.BuyResumePremium(
        gh<_i471.ResumeRepository>(),
        gh<_i472.PaymentGateway>(),
        gh<_i472.StoreBilling>(),
      ),
    );
    gh.factory<_i948.BookInterviewCubit>(
      () => _i948.BookInterviewCubit(
        gh<_i1037.InterviewsRepository>(),
        gh<_i1037.BookMockInterview>(),
      ),
    );
    gh.factory<_i472.RecoverStorePurchases>(
      () => _i472.RecoverStorePurchases(
        gh<_i472.PaymentsRepository>(),
        gh<_i472.StoreBilling>(),
      ),
    );
    gh.factory<_i768.WorkshopsListCubit>(
      () => _i768.WorkshopsListCubit(gh<_i179.WorkshopsRepository>()),
    );
    gh.factory<_i757.GetMyProfile>(
      () => _i757.GetMyProfile(gh<_i233.ProfileRepository>()),
    );
    gh.factory<_i757.SaveProfile>(
      () => _i757.SaveProfile(gh<_i233.ProfileRepository>()),
    );
    gh.factory<_i757.UploadProfilePhoto>(
      () => _i757.UploadProfilePhoto(gh<_i233.ProfileRepository>()),
    );
    gh.factory<_i757.RemoveProfilePhoto>(
      () => _i757.RemoveProfilePhoto(gh<_i233.ProfileRepository>()),
    );
    gh.factory<_i757.SetOpenToWork>(
      () => _i757.SetOpenToWork(gh<_i233.ProfileRepository>()),
    );
    gh.factory<_i757.SaveResumeSettings>(
      () => _i757.SaveResumeSettings(gh<_i233.ProfileRepository>()),
    );
    gh.factory<_i757.DeleteProfile>(
      () => _i757.DeleteProfile(gh<_i233.ProfileRepository>()),
    );
    gh.factory<_i472.PayForCourse>(
      () => _i472.PayForCourse(
        gh<_i472.PaymentsRepository>(),
        gh<_i472.PaymentGateway>(),
        gh<_i472.StoreBilling>(),
      ),
    );
    gh.factory<_i776.BlogCubit>(
      () => _i776.BlogCubit(gh<_i953.GetBlogPosts>(), gh<_i161.LinkLauncher>()),
    );
    gh.factory<_i957.CheckoutCubit>(
      () => _i957.CheckoutCubit(
        gh<_i472.GetPaymentOptions>(),
        gh<_i472.PayForCourse>(),
        gh<_i472.RecoverStorePurchases>(),
        gh<_i472.StoreBilling>(),
        gh<_i460.SharedPreferences>(),
      ),
    );
    gh.factory<_i1014.PaymentsCubit>(
      () => _i1014.PaymentsCubit(
        gh<_i472.GetPaymentHistory>(),
        gh<_i472.GetPurchases>(),
      ),
    );
    gh.factory<_i224.JobsBloc>(
      () => _i224.JobsBloc(gh<_i883.GetJobsMeta>(), gh<_i883.SearchJobs>()),
    );
    gh.factory<_i561.JobDetailCubit>(
      () => _i561.JobDetailCubit(
        gh<_i883.GetJobDetail>(),
        gh<_i883.IsJobSaved>(),
        gh<_i883.ToggleSavedJob>(),
        gh<_i883.ReportJob>(),
        gh<_i161.LinkLauncher>(),
      ),
    );
    gh.factory<_i611.SavedJobsCubit>(
      () => _i611.SavedJobsCubit(
        gh<_i883.GetSavedJobs>(),
        gh<_i883.ToggleSavedJob>(),
      ),
    );
    gh.factory<_i321.WatchAuthState>(
      () => _i321.WatchAuthState(gh<_i291.AuthRepository>()),
    );
    gh.factory<_i321.SignInWithGoogle>(
      () => _i321.SignInWithGoogle(gh<_i291.AuthRepository>()),
    );
    gh.factory<_i321.SignInWithEmail>(
      () => _i321.SignInWithEmail(gh<_i291.AuthRepository>()),
    );
    gh.factory<_i321.SignUpWithEmail>(
      () => _i321.SignUpWithEmail(gh<_i291.AuthRepository>()),
    );
    gh.factory<_i321.SendPasswordReset>(
      () => _i321.SendPasswordReset(gh<_i291.AuthRepository>()),
    );
    gh.factory<_i321.DeleteAccount>(
      () => _i321.DeleteAccount(gh<_i291.AuthRepository>()),
    );
    gh.factory<_i321.SignOut>(() => _i321.SignOut(gh<_i291.AuthRepository>()));
    gh.lazySingleton<_i463.CoursesCubit>(
      () => _i463.CoursesCubit(
        gh<_i321.WatchAuthState>(),
        gh<_i1006.GetCourses>(),
        gh<_i1006.GetNextBatch>(),
        gh<_i1006.GetMyRegistration>(),
        gh<_i1006.RegisterForCourse>(),
        gh<_i179.WorkshopsRepository>(),
        gh<_i472.GetPurchases>(),
      ),
    );
    gh.lazySingleton<_i311.ProfileCubit>(
      () => _i311.ProfileCubit(
        gh<_i321.WatchAuthState>(),
        gh<_i757.GetMyProfile>(),
        gh<_i757.SaveProfile>(),
        gh<_i757.UploadProfilePhoto>(),
        gh<_i757.RemoveProfilePhoto>(),
        gh<_i757.SetOpenToWork>(),
        gh<_i757.SaveResumeSettings>(),
        gh<_i757.DeleteProfile>(),
        gh<_i233.ProfileDraftStore>(),
      ),
    );
    gh.factory<_i279.GuestResumeCubit>(
      () => _i279.GuestResumeCubit(
        gh<_i471.ResumeRepository>(),
        gh<_i311.ProfileCubit>(),
      ),
    );
    gh.lazySingleton<_i783.AuthCubit>(
      () => _i783.AuthCubit(
        gh<_i321.WatchAuthState>(),
        gh<_i321.SignInWithGoogle>(),
        gh<_i321.SignInWithEmail>(),
        gh<_i321.SignUpWithEmail>(),
        gh<_i321.SendPasswordReset>(),
        gh<_i321.SignOut>(),
      ),
    );
    gh.factory<_i680.ResumeCubit>(
      () => _i680.ResumeCubit(
        gh<_i311.ProfileCubit>(),
        gh<_i471.GetResumePremium>(),
        gh<_i471.MakeResumePdf>(),
        gh<_i471.MakeResumeWord>(),
        gh<_i471.CheckResumeAts>(),
        gh<_i471.GetResumeVersions>(),
        gh<_i471.RunResumeAi>(),
        gh<_i471.ResumeRepository>(),
        gh<_i471.BuyResumePremium>(),
        gh<_i471.RecoverResumePurchases>(),
      ),
    );
    gh.factory<_i948.InterviewsCubit>(
      () => _i948.InterviewsCubit(
        gh<_i1037.InterviewsRepository>(),
        gh<_i783.AuthCubit>(),
      ),
    );
    gh.lazySingleton<_i986.AppRouter>(
      () => _i986.AppRouter(gh<_i783.AuthCubit>()),
    );
    return this;
  }
}

class _$RegisterModule extends _i859.RegisterModule {}
