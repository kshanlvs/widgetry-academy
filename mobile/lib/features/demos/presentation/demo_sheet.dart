import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:widgetry_academy/core/config/app_config.dart';
import 'package:widgetry_academy/core/di/injection.dart';
import 'package:widgetry_academy/core/network/api_client.dart';
import 'package:widgetry_academy/core/theme/app_colors.dart';
import 'package:widgetry_academy/core/utils/link_launcher.dart';
import 'package:widgetry_academy/core/widgets/common.dart';
import 'package:widgetry_academy/features/auth/presentation/cubit/auth_cubit.dart';
import 'package:widgetry_academy/features/batch/presentation/batch_widgets.dart' show friendlyError;
import 'package:widgetry_academy/features/demos/data/demos_repository.dart';
import 'package:widgetry_academy/features/demos/domain/demo.dart';

const _nameKey = 'demo_name';
const _phoneKey = 'demo_phone';

/// Opens the free demo form. [slug] is the course to choose first. Returns true once a request was sent.
Future<bool> showDemoSheet(BuildContext context, {String? slug}) async {
  final repo = DemosRepository(getIt<ApiClient>());
  final prefs = getIt<SharedPreferences>();
  final user = context.read<AuthCubit>().state.user;
  var booked = false;
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (_) => DemoForm(
      slug: slug,
      name: user?.displayName ?? prefs.getString(_nameKey) ?? '',
      phone: prefs.getString(_phoneKey) ?? '',
      courses: repo.catalog,
      onBook: (r) async {
        final already = await repo.book(name: r.name, phone: r.phone, courseKey: r.course.key, time: r.time, email: user?.email);
        booked = true;
        await prefs.setString(_nameKey, r.name);
        await prefs.setString(_phoneKey, r.phone.startsWith('91') && r.phone.length == 12 ? r.phone.substring(2) : '+${r.phone}');
        return already;
      },
      onWhatsApp: (text) => getIt<LinkLauncher>().openExternal('https://wa.me/${AppConfig.whatsappNumber}?text=${Uri.encodeComponent(text)}'),
    ),
  );
  return booked;
}

typedef DemoRequest = ({String name, String phone, CatalogCourse course, String? time});

class DemoForm extends StatefulWidget {
  const DemoForm({super.key, this.slug, this.name = '', this.phone = '', required this.courses, required this.onBook, required this.onWhatsApp});
  final String? slug;
  final String name;
  final String phone;
  final Future<List<CatalogCourse>> Function() courses;
  final Future<bool> Function(DemoRequest) onBook;
  final ValueChanged<String> onWhatsApp;

  static const times = ['Weekday evening', 'Weekend morning', 'Weekend afternoon'];

  @override
  State<DemoForm> createState() => _DemoFormState();
}

class _DemoFormState extends State<DemoForm> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.name);
  late final _phone = TextEditingController(text: widget.phone);
  List<CatalogCourse> _courses = CatalogCourse.fallback;
  late String _key = _keyFor(_courses);
  bool _touched = false;
  String? _time;
  bool _busy = false;
  String? _error;
  DemoRequest? _sent;
  bool _already = false;

  String _keyFor(List<CatalogCourse> list) => (list.where((c) => c.slug == widget.slug).firstOrNull ?? list.first).key;

  @override
  void initState() {
    super.initState();
    _loadCourses();
  }

  Future<void> _loadCourses() async {
    try {
      final list = (await widget.courses()).where((c) => c.demo && c.key.isNotEmpty).toList();
      if (!mounted || list.isEmpty || _busy || _sent != null) return;
      setState(() {
        _courses = list;
        if (!_touched || !list.any((c) => c.key == _key)) _key = _keyFor(list);
      });
    } catch (_) {
      // The built-in list still works
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !(_form.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();
    final DemoRequest r = (name: _name.text.trim(), phone: cleanWhatsApp(_phone.text)!, course: _courses.firstWhere((c) => c.key == _key), time: _time);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final already = await widget.onBook(r);
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      setState(() {
        _sent = r;
        _already = already;
      });
    } catch (e) {
      if (mounted) setState(() => _error = friendlyError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.xl + MediaQuery.viewInsetsOf(context).bottom),
        child: _sent == null ? _fields(context) : _done(context, _sent!),
      );

  Widget _fields(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    return Form(
      key: _form,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Book a free demo class', style: t.headlineSmall),
        const SizedBox(height: 4),
        Text('Live online, no payment. We confirm your time on WhatsApp.', style: t.bodyMedium?.copyWith(color: p.muted)),
        const SizedBox(height: Space.xl),
        TextFormField(
          controller: _name,
          enabled: !_busy,
          maxLength: 60,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.name],
          decoration: const InputDecoration(labelText: 'Your name', counterText: ''),
          validator: (v) => (v ?? '').trim().length < 2 ? 'Enter your name' : null,
        ),
        const SizedBox(height: Space.md),
        TextFormField(
          controller: _phone,
          enabled: !_busy,
          maxLength: 18,
          keyboardType: TextInputType.phone,
          autofillHints: const [AutofillHints.telephoneNumber],
          decoration: const InputDecoration(labelText: 'WhatsApp number', hintText: '98765 43210', counterText: '', errorMaxLines: 3),
          validator: (v) => cleanWhatsApp(v ?? '') == null ? 'Enter a 10-digit WhatsApp number. Outside India, start with + and your country code.' : null,
        ),
        const SizedBox(height: Space.md),
        DropdownButtonFormField<String>(
          // A new list from the server needs a fresh field
          key: ValueKey(_courses),
          initialValue: _key,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Course'),
          items: [for (final c in _courses) DropdownMenuItem(value: c.key, child: Text(c.name, overflow: TextOverflow.ellipsis))],
          onChanged: _busy
              ? null
              : (v) => setState(() {
                    _key = v ?? _key;
                    _touched = true;
                  }),
        ),
        const SizedBox(height: Space.lg),
        Text('Best time for you', style: t.titleSmall),
        const SizedBox(height: Space.sm),
        Wrap(spacing: Space.sm, runSpacing: Space.xs, children: [
          for (final x in DemoForm.times)
            ChoiceChip(label: Text(x), selected: _time == x, onSelected: _busy ? null : (on) => setState(() => _time = on ? x : null)),
        ]),
        if (_error != null) ...[
          const SizedBox(height: Space.md),
          Semantics(liveRegion: true, child: Text(_error!, style: t.bodyMedium?.copyWith(color: Theme.of(context).colorScheme.error, fontWeight: FontWeight.w600))),
        ],
        const SizedBox(height: Space.xl),
        SizedBox(width: double.infinity, child: FilledButton(onPressed: _busy ? null : _submit, child: BusyLabel(busy: _busy, label: 'Book my free demo'))),
        const SizedBox(height: Space.md),
        Text('We use your number only to arrange the demo.', style: t.bodySmall?.copyWith(color: p.muted)),
      ]),
    );
  }

  Widget _done(BuildContext context, DemoRequest r) {
    final t = Theme.of(context).textTheme;
    final p = Palette.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(Icons.check_circle_rounded, size: 44, color: p.accent),
      const SizedBox(height: Space.md),
      Text('Your demo request is in', style: t.headlineSmall),
      const SizedBox(height: Space.sm),
      Text(
        '${_already ? 'You had already asked for this demo, so we kept one request. ' : ''}We\'ll message you on WhatsApp to confirm a time for ${r.course.name}.',
        style: t.bodyMedium?.copyWith(color: p.muted, height: 1.5),
      ),
      const SizedBox(height: Space.xl),
      SizedBox(
        width: double.infinity,
        child: FilledButton(
          onPressed: () => widget.onWhatsApp('Hi! I booked a free demo for ${r.course.name}. My name is ${r.name}.${r.time == null ? '' : ' Best time: ${r.time}.'}'),
          child: const Text('Say hi on WhatsApp'),
        ),
      ),
      const SizedBox(height: Space.xs),
      SizedBox(width: double.infinity, child: TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Done'))),
    ]);
  }
}
