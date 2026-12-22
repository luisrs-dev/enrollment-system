import {Component, inject} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {firstValueFrom} from 'rxjs';
import {certificateReasons, CertificateStudent, formatRut} from '../../shared/enrollment';

@Component({
  selector:'app-certificates',
  imports:[FormsModule],
  styles: [`
    main {margin-top:clamp(20px,6vh,64px)}
    h1 {font-size:2rem}
    form, section {display:grid; gap:20px; margin-top:22px}
    small {font-weight:400;font-size:.95rem;color:var(--muted)}
    button {min-height:50px}
    .exit {background:white;color:var(--primary)}
    .intro {color:var(--primary);font-weight:700;margin:0 0 10px}
  `],
  template:`
  <main class="shell narrow card">
    <p class="intro">Escuela Francisco Urrutia Urrutia</p>
    <h1>Certificado de alumno regular</h1>
    @if (!students.length) {
      <form (ngSubmit)="login()">
        <label>RUT del alumno
          <input name="rut" [(ngModel)]="rut" (blur)="format()" placeholder="12.345.678-5" maxlength="16" required>
        </label>
        <label>Clave de 6 números
          <small>Escribe los últimos 6 números del RUT del alumno antes del guion. Para 12.345.678-5, la clave es 345678.</small>
          <input name="pin" [(ngModel)]="pin" type="password" inputmode="numeric" autocomplete="off" pattern="[0-9]{6}" maxlength="6" required>
        </label>
        <button [disabled]="busy">{{busy ? 'Consultando…' : 'Ingresar'}}</button>
      </form>
    } @else {
      <section>
        @if (students.length === 1) {
          <div><strong>{{students[0].name}}</strong><br>{{students[0].grade}} · Año escolar {{students[0].year}}</div>
        } @else {
          <label>Matrícula
            <select [(ngModel)]="selected">
              @for (s of students; track s.id) {
                <option [value]="s.id">{{s.name}} · {{s.grade}} · {{s.year}}</option>
              }
            </select>
          </label>
        }
        <label>¿Para qué necesitas el certificado?
          <select [(ngModel)]="reason">
            @for (item of reasons; track item) { <option>{{item}}</option> }
          </select>
        </label>
        <button (click)="download()" [disabled]="busy">{{busy ? 'Generando…' : 'Descargar PDF'}}</button>
        <button class="exit" (click)="logout()" [disabled]="busy">Salir o consultar otro alumno</button>
      </section>
    }
    @if (error) { <p class="error" role="alert">{{error}}</p> }
  </main>`
})
export class Certificates {
  private http = inject(HttpClient);
  rut = '';
  pin = '';
  error = '';
  busy = false;
  students: CertificateStudent[] = [];
  selected = '';
  reasons = certificateReasons;
  reason: string = this.reasons[0];

  format() { this.rut = formatRut(this.rut); }
  logout() {
    this.rut = this.pin = this.selected = this.error = '';
    this.students = [];
    this.reason = this.reasons[0];
  }
  async login() {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      this.students = await firstValueFrom(this.http.post<CertificateStudent[]>('/api/certificates', {rut:this.rut,pin:this.pin}));
      this.selected = this.students[0].id;
    } catch (e) {
      this.error = e instanceof HttpErrorResponse && typeof e.error?.message === 'string'
        ? e.error.message : 'No se pudo ingresar. Revisa tu conexión e intenta nuevamente.';
    } finally { this.busy = false; }
  }
  async download() {
    this.busy = true;
    this.error = '';
    try {
      const pdf = await firstValueFrom(this.http.post('/api/certificates',
        {rut:this.rut,pin:this.pin,id:this.selected,reason:this.reason}, {responseType:'blob'}));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(pdf);
      link.download = 'certificado-alumno-regular-' + this.students[0].year + '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      this.error = 'No se pudo descargar el certificado. Vuelve a ingresar o consulta con la escuela.';
    } finally { this.busy = false; }
  }
}
