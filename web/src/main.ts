import {Certificates} from './certificates';
import {Component, inject, input, OnInit} from '@angular/core';
import {bootstrapApplication, DomSanitizer, SafeResourceUrl} from '@angular/platform-browser';
import {FormsModule} from '@angular/forms';
import {provideHttpClient, HttpClient, HttpErrorResponse} from '@angular/common/http';
import {DatePipe} from '@angular/common';
import {provideRouter, Router, RouterLink, RouterOutlet} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {
  Application, benefits, caregiver, Enrollment, enrollmentYearLimits, family, Field, formatRut, guardian, health, housing,
  meal, mealCommitments, mealUseCommitment, parentRoles, photoConsentText, recordsNotice, Role, rutCharacters, Status, statuses, student, User, Values,
} from '../../shared/enrollment';

function message(error: unknown) {
  if (!(error instanceof HttpErrorResponse)) return 'No se pudo completar la acción.';
  const detail = error.error?.message;
  return Array.isArray(detail) ? 'Revisa estos campos: ' + detail.join(', ') :
    typeof detail === 'string' ? detail : 'No se pudo conectar con el servidor.';
}

@Component({
  selector: 'app-fields', imports: [FormsModule],
  template: `
    <div class="fields">
      @for (field of fields(); track field.key) {
        @if (visible(field)) {
          <label [class.wide]="field.type === 'textarea' || field.key === 'pie'">
            <span>{{field.label}}{{!readonly() && required(field) ? ' *' : ''}}</span>
            @if (readonly()) {
              <strong>{{values()[field.key] || '—'}}</strong>
            } @else if (field.options) {
              <select [(ngModel)]="values()[field.key]" [required]="required(field)">
                <option value="">Selecciona</option>
                @if (editingExisting() && values()[field.key] && !field.options.includes(values()[field.key])) {
                  <option [value]="values()[field.key]">{{values()[field.key]}} (registro anterior)</option>
                }
                @for (option of field.options; track option) { <option [value]="option">{{option}}</option> }
              </select>
            } @else if (field.key === 'rut') {
              <input type="text" autocapitalize="characters" spellcheck="false"
                placeholder="12.345.678-5" [value]="values()[field.key] || ''"
                (input)="maskRut($event, field.key)" [required]="required(field)">
            } @else if (field.type === 'tel') {
              <span class="phone-field">
                <span class="phone-prefix" aria-hidden="true">+569</span>
                <input type="tel" inputmode="numeric" [attr.pattern]="editingExisting() ? null : '[0-9]{8}'"
                  placeholder="12345678" aria-label="Teléfono móvil, 8 dígitos después de +569"
                  [value]="phoneInput(values()[field.key])"
                  (input)="maskPhone($event, field.key)" [required]="required(field)">
              </span>
            } @else if (field.type === 'textarea') {
              <textarea [(ngModel)]="values()[field.key]" [required]="required(field)" maxlength="350" rows="3"></textarea>
            } @else {
              <input [type]="field.type === 'number' ? 'text' : field.type || 'text'"
                [attr.inputmode]="field.type === 'number' ? 'numeric' : null"
                [attr.pattern]="field.type === 'number' ? '[0-9]{1,12}' : null"
                [attr.maxlength]="field.type === 'number' ? 12 : 120"
                [(ngModel)]="values()[field.key]" [required]="required(field)">
            }
          </label>
        }
      }
    </div>
  `,
})
class FieldsComponent {
  fields = input.required<Field[]>();
  values = input.required<Values>();
  readonly = input(false);
  editingExisting = input(false);

  visible(field: Field) {
    return !field.requiredWhenYes || this.values()[field.requiredWhenYes] === 'Sí' ||
      (this.readonly() && Boolean(this.values()[field.key])) ||
      (this.editingExisting() && !this.values()[field.requiredWhenYes] && Boolean(this.values()[field.key]));
  }

  required(field: Field) {
    return !this.editingExisting() && (field.required === true || Boolean(field.requiredWhenYes));
  }

  maskRut(event: Event, key: string) {
    const control = event.target as HTMLInputElement;
    const beforeCaret = rutCharacters(control.value.slice(0, control.selectionStart ?? control.value.length)).length;
    const clean = rutCharacters(control.value).replace(/K(?=.)/g, '').slice(0, 10);
    const formatted = formatRut(clean);
    if (formatted !== control.value) {
      control.value = formatted;
      let caret = 0;
      while (caret < formatted.length && rutCharacters(formatted.slice(0, caret)).length < beforeCaret) caret++;
      control.setSelectionRange(caret, caret);
    }
    this.values()[key] = formatted;
  }

  phoneInput(value: string | undefined) {
    return value?.startsWith('+569') ? value.slice(4) : value || '';
  }

  maskPhone(event: Event, key: string) {
    const control = event.target as HTMLInputElement;
    const raw = control.value.trim();
    const digits = raw.replace(/^\+56[\s-]*9/, '').replace(/\D/g, '');
    const national = (digits.length === 11 && digits.startsWith('569') ? digits.slice(3) : digits).slice(0, 8);
    if (control.value !== national) control.value = national;
    this.values()[key] = national ? '+569' + national : '';
  }
}

const definitions = {caregiver, family, guardian, housing, benefits, student, health, meal};
const freshStudent = () => Object.fromEntries([...student, ...health].map(field => [field.key, '']));
@Component({
  imports: [FieldsComponent, FormsModule],
  templateUrl: './form.html',
})
class EnrollmentForm implements OnInit {
  private http = inject(HttpClient);
  readonly fields = definitions;
  readonly commitments = mealCommitments;
  readonly mealUseNotice = mealUseCommitment;
  readonly parentFields = family.filter(field => field.key !== 'role').map(field => ({...field, required: false}));
  readonly parents: Values[] = parentRoles.map(role => ({role}));
  readonly notice = recordsNotice;
  readonly photoConsentText = photoConsentText;
  data: Application & {primaryGuardian: Values; alternateGuardian: Values} = {
    year: 0, caregiver: {}, family: [], primaryGuardian: {}, alternateGuardian: {}, housing: {}, benefits: {},
    students: [freshStudent()], meal: {}, acknowledged: false, mealUseAccepted: false,
  };
  busy = false;
  error = '';
  receipt = '';
  yearLoading = false;
  ngOnInit() { void this.loadYear(); }
  async loadYear() {
    this.yearLoading = true;
    this.error = '';
    try {
      this.data.year = (await firstValueFrom(this.http.get<{year: number}>('/api/settings/enrollment-year'))).year;
    } catch {
      this.data.year = 0;
      this.error = 'No se pudo cargar el año de matrícula.';
    } finally {
      this.yearLoading = false;
    }
  }
  review(form: HTMLFormElement, dialog: HTMLDialogElement) {
    if (!this.data.year || this.busy || dialog.open || !form.reportValidity()) return;
    dialog.showModal();
  }
  async submit(form: HTMLFormElement, dialog: HTMLDialogElement) {
    if (!dialog.open) return;
    dialog.close();
    if (!this.data.year || !form.reportValidity() || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      this.receipt = (await firstValueFrom(this.http.post<{id: string}>('/api/enrollments', {
        ...this.data,
        students: this.data.students.map(person => ({...person, photoConsent: person['photoConsent'] || 'No'})),
        family: this.parents.filter(parent => this.parentFields.some(field => parent[field.key]?.trim())),
      }))).id;
      window.scrollTo(0, 0);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409) await this.loadYear();
      if (this.data.year) this.error = message(error);
    } finally {
      this.busy = false;
    }
  }
  addStudent(dialog?: HTMLDialogElement) {
    if (this.data.students.length >= 12) return;
    dialog?.close();
    this.data.students.push(freshStudent());
    const id = 'student-' + this.data.students.length;
    requestAnimationFrame(() => document.getElementById(id)?.querySelector('input')?.focus());
  }
}

@Component({
  imports: [FormsModule],
  template: `
    <main class="shell narrow"><section class="card">
      <p class="eyebrow">Equipo escolar</p><h1>Iniciar sesión</h1>
      <form class="stack" (ngSubmit)="login()">
        <label>Correo electrónico<input name="email" type="email" autocomplete="username" required [(ngModel)]="email"></label>
        <label>Contraseña<input name="password" type="password" autocomplete="current-password" required [(ngModel)]="password"></label>
        @if (error) { <p class="error" role="alert">{{error}}</p> }
        <button [disabled]="busy">{{busy ? 'Ingresando…' : 'Ingresar al panel'}}</button>
      </form>
    </section></main>
  `,
})
class Login {
  private http = inject(HttpClient);
  private router = inject(Router);
  email = '';
  password = '';
  error = '';
  busy = false;
  async login() {
    if (this.busy || !this.email || !this.password) return;
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.http.post('/api/login', {email: this.email, password: this.password}));
      await this.router.navigateByUrl('/administracion');
    } catch (error) {
      this.error = message(error);
    } finally {
      this.busy = false;
    }
  }
}

interface Summary {
  id: string;
  year: number;
  submittedAt: string;
  status: Status;
  caregiver: string;
  student: {name: string; rut: string; grade: string};
}
@Component({
  imports: [FormsModule, DatePipe, FieldsComponent],
  templateUrl: './dashboard.html',
})
class Dashboard implements OnInit {
  private http = inject(HttpClient);
  private router = inject(Router);
  readonly fields = definitions;
  readonly statuses = statuses;
  user?: User;
  items: Summary[] = [];
  users: User[] = [];
  detail?: Enrollment;
  enrollmentDraft?: Enrollment & {primaryGuardian: Values; alternateGuardian: Values; father: Values; mother: Values};
  readonly parentFields = family.filter(field => field.key !== 'role');
  editing?: User & {password: string};
  query = '';
  filter: Status | '' = '';
  grade = '';
  tab: 'enrollments' | 'printing' | 'users' | 'settings' = 'enrollments';
  readonly yearLimits = enrollmentYearLimits;
  enrollmentYear: number | null = null;
  busy = false;
  error = '';
  feedback = '';
  printYear = 0;
  printGrade = '';
  printStatus: Status | '' = 'Matriculada';
  printQuery = '';
  selected = new Set<string>();
  preview?: {url: string; source: SafeResourceUrl; filename: string};
  private sanitizer = inject(DomSanitizer);

  get printYears() {
    return [...new Set([this.printYear, ...this.items.map(item => item.year), ...(this.enrollmentYear ? [this.enrollmentYear] : [])])]
      .sort((a, b) => b - a);
  }
  get printGrades() {
    return [...new Set(this.items.filter(item => item.year === this.printYear).map(item => item.student.grade))]
      .sort((a, b) => a.localeCompare(b, 'es-CL', {numeric: true}));
  }
  get courseItems() {
    return this.items.filter(item => item.year === this.printYear && item.student.grade === this.printGrade &&
      (!this.printStatus || item.status === this.printStatus))
      .sort((a, b) => a.student.name.localeCompare(b.student.name, 'es-CL'));
  }
  get printRows() {
    const query = this.printQuery.trim().toLowerCase();
    const rut = query.replace(/[.\s-]/g, '');
    return this.courseItems.filter(({student}) => student.name.toLowerCase().includes(query) ||
      (rut && rutCharacters(student.rut).includes(rut.toUpperCase())));
  }
  resetPrint() {
    this.selected.clear();
    this.printQuery = '';
    this.error = '';
  }
  togglePrint(id: string) {
    if (this.selected.has(id)) this.selected.delete(id);
    else this.selected.add(id);
  }
  selectVisible() {
    for (const item of this.printRows) this.selected.add(item.id);
  }
  clearPreview() {
    if (this.preview) URL.revokeObjectURL(this.preview.url);
    this.preview = undefined;
  }
  ngOnDestroy() { this.clearPreview(); }
  async generatePdf(dialog: HTMLDialogElement) {
    const course = this.courseItems;
    const chosen = course.filter(item => this.selected.has(item.id));
    if (!chosen.length) return;
    await this.run(async () => {
      const file = await firstValueFrom(this.http.post('/api/enrollments/pdf', {
        ids: chosen.map(item => item.id), year: this.printYear, grade: this.printGrade,
        status: this.printStatus || undefined,
      }, {responseType: 'blob'}));
      if (file.type !== 'application/pdf' || !dialog.isConnected) return;
      const single = chosen.length === 1;
      const name = (single ? chosen[0].student.name : this.printGrade).normalize('NFD')
        .replace(/[\u0300-\u036f°]/g, '').replace(/[^a-zA-Z0-9]+/g, '-');
      const suffix = single || chosen.length === course.length ? '' : '-' + chosen.length + '-seleccionados';
      const filename = (single ? 'Matricula_' : 'Matriculas_') + this.printYear + '_' + name + suffix + '.pdf';
      const url = URL.createObjectURL(file);
      this.preview = {url, filename, source: this.sanitizer.bypassSecurityTrustResourceUrl(url)};
      dialog.showModal();
    });
  }
  get grades() {
    return [...new Set(this.items.map(item => item.student.grade))].sort(
      (a, b) => a.localeCompare(b, 'es-CL', {numeric: true}));
  }
  get filtered() {
    const query = this.query.trim().toLowerCase();
    return this.items.filter(item => (!this.filter || item.status === this.filter) &&
      (!this.grade || item.student.grade === this.grade) &&
      [item.caregiver, String(item.year), item.student.name, item.student.rut, item.student.grade]
        .some(text => text.toLowerCase().includes(query)));
  }
  count(status: Status) { return this.items.filter(item => item.status === status).length; }
  async ngOnInit() {
    await this.run(async () => {
      this.user = await firstValueFrom(this.http.get<User>('/api/me'));
      await this.loadItems();
    });
  }
  async run(task: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.feedback = '';
    try { await task(); } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) await this.router.navigateByUrl('/acceso');
      else if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
        this.error = [404, 409].includes(error.status) ? 'El listado cambió. Vuelve a abrir Impresiones para actualizarlo.' : 'No se pudo generar el PDF.';
      } else this.error = message(error);
    } finally { this.busy = false; }
  }
  async loadItems() { this.items = await firstValueFrom(this.http.get<Summary[]>('/api/enrollments')); }
  async showTab(tab: Dashboard['tab']) {
    await this.run(async () => {
      if (tab === 'users') this.users = await firstValueFrom(this.http.get<User[]>('/api/users'));
      if (tab === 'settings' || tab === 'printing') {
        this.enrollmentYear = (await firstValueFrom(this.http.get<{year: number}>('/api/settings/enrollment-year'))).year;
      }
      if (tab === 'printing') {
        await this.loadItems();
        this.printYear = this.enrollmentYear!;
        this.printGrade = '';
        this.printStatus = 'Matriculada';
        this.resetPrint();
      }
      this.tab = tab;
      this.detail = undefined;
      this.enrollmentDraft = undefined;
      this.editing = undefined;
    });
  }
  async saveEnrollmentYear(form: HTMLFormElement) {
    if (!form.reportValidity()) return;
    await this.run(async () => {
      const {year} = await firstValueFrom(this.http.patch<{year: number}>('/api/settings/enrollment-year', {
        year: this.enrollmentYear,
      }));
      this.enrollmentYear = year;
      this.feedback = 'Año de matrícula actualizado.';
    });
  }
  async open(id: string) {
    await this.run(async () => {
      this.detail = await firstValueFrom(this.http.get<Enrollment>('/api/enrollments/' + id));
      window.scrollTo(0, 0);
    });
  }
  editEnrollment(record: Enrollment) {
    const copy = structuredClone(record);
    this.enrollmentDraft = {
      ...copy,
      primaryGuardian: copy.primaryGuardian ?? {},
      alternateGuardian: copy.alternateGuardian ?? {},
      father: copy.family.find(person => person.role === 'Padre') ?? {},
      mother: copy.family.find(person => person.role === 'Madre') ?? {},
    };
    this.error = '';
    this.feedback = '';
    window.scrollTo(0, 0);
  }
  async saveEnrollment(form: HTMLFormElement) {
    const original = this.detail;
    const draft = this.enrollmentDraft;
    if (!original || !draft || !form.reportValidity()) return;
    const delta = (values: Values, previous: Values = {}) => {
      const entries = Object.entries(values).filter(([key, value]) => value !== (previous[key] ?? ''));
      return entries.length ? Object.fromEntries(entries) : undefined;
    };
    await this.run(async () => {
      this.detail = await firstValueFrom(this.http.patch<Enrollment>('/api/enrollments/' + original.id + '/details', {
        year: draft.year === original.year ? undefined : draft.year,
        caregiver: delta(draft.caregiver, original.caregiver),
        primaryGuardian: delta(draft.primaryGuardian, original.primaryGuardian),
        alternateGuardian: delta(draft.alternateGuardian, original.alternateGuardian),
        family: {
          Padre: delta(draft.father, original.family.find(person => person.role === 'Padre')),
          Madre: delta(draft.mother, original.family.find(person => person.role === 'Madre')),
        },
        housing: delta(draft.housing, original.housing),
        benefits: delta(draft.benefits, original.benefits),
        student: delta(draft.students[0], original.students[0]),
        meal: delta(draft.meal, original.meal),
      }));
      this.enrollmentDraft = undefined;
      await this.loadItems();
      this.feedback = 'Solicitud actualizada.';
      window.scrollTo(0, 0);
    });
  }
  async saveDetail(detail: Enrollment) {
    await this.run(async () => {
      this.detail = await firstValueFrom(this.http.patch<Enrollment>('/api/enrollments/' + detail.id,
        {status: detail.status, enrollmentDate: detail.enrollmentDate}));
      await this.loadItems();
      this.feedback = 'Cambios guardados.';
    });
  }
  async deleteEnrollment(record: Enrollment) {
    if (this.busy || !window.confirm('¿Eliminar definitivamente la solicitud de ' + record.students[0].name + '?')) return;
    await this.run(async () => {
      await firstValueFrom(this.http.delete('/api/enrollments/' + record.id, {body: {}}));
      this.detail = undefined;
      this.items = this.items.filter(item => item.id !== record.id);
      this.feedback = 'Solicitud eliminada.';
      window.scrollTo(0, 0);
    });
  }
  async download(id: string) {
    await this.run(async () => {
      const file = await firstValueFrom(this.http.get('/api/enrollments/' + id + '/pdf', {responseType: 'blob'}));
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'matricula-' + id + '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  edit(user?: User) {
    this.editing = {...(user || {id: '', name: '', email: '', role: 'staff' as Role, active: true}), password: ''};
    this.error = '';
    this.feedback = '';
  }
  async saveUser(form: HTMLFormElement, user: User & {password: string}) {
    if (!form.reportValidity()) return;
    await this.run(async () => {
      const {id, ...body} = user;
      await firstValueFrom(id ? this.http.patch('/api/users/' + id, body) : this.http.post('/api/users', body));
      this.editing = undefined;
      this.user = await firstValueFrom(this.http.get<User>('/api/me'));
      this.users = await firstValueFrom(this.http.get<User[]>('/api/users'));
      this.feedback = 'Usuario guardado.';
    });
  }
  async logout() {
    await this.run(async () => {
      await firstValueFrom(this.http.post('/api/logout', {}));
      await this.router.navigateByUrl('/acceso');
    });
  }
}

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet],
  template: `
    <header class="topbar"><nav class="shell nav">
      <a routerLink="/" class="brand"><img class="brand-logo" src="escuela-logo.jpeg" alt="Escuela La Quinta, Longaví" width="48" height="48"> Matrículas escolares</a>
    </nav></header>
    <router-outlet />
  `,
})
class App {}
void bootstrapApplication(App, {providers: [provideHttpClient(), provideRouter([
  {path: '', component: EnrollmentForm},
  {path: 'certificados', title: 'Certificado de alumno regular', component: Certificates},
  {path: 'acceso', component: Login},
  {path: 'administracion', component: Dashboard},
  {path: '**', redirectTo: ''},
])]});
