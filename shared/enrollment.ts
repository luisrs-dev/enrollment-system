export const defaultEnrollmentYear = 2027;
export const enrollmentYearLimits = {min: 2000, max: 2100};

export interface Field {
  key: string;
  label: string;
  type?: 'date' | 'number' | 'tel' | 'textarea';
  options?: string[];
  required?: boolean;
  requiredWhenYes?: string;
}
const yesNo = ['Sí', 'No'];
const nameRut: Field[] = [
  {key: 'name', label: 'Nombres y apellidos', required: true},
  {key: 'rut', label: 'RUT', required: true},
];
export const caregiver: Field[] = [...nameRut,
  {key: 'address', label: 'Dirección', required: true},
  {key: 'phone', label: 'Teléfono', type: 'tel', required: true},
];
export const guardian: Field[] = [...nameRut, {key: 'phone', label: 'Teléfono', type: 'tel', required: true}];
export const photoConsentText = 'Autorizo al establecimiento a utilizar fotografías de este estudiante en sus publicaciones, incluidas sus redes sociales y su sitio web.';
export const parentRoles = ['Padre', 'Madre'] as const;
export const family: Field[] = [
  {key: 'role', label: 'Parentesco', options: [...parentRoles], required: true},
  ...nameRut.map(field => ({...field, required: field.key === 'name'})),
  {key: 'birth', label: 'Fecha de nacimiento', type: 'date'},
  {
    key: 'schooling', label: 'Nivel de escolaridad',
    options: ['Sin escolaridad formal', 'Básica incompleta', 'Básica', 'Media incompleta', 'Media', 'Técnica de nivel superior', 'Universitaria', 'Otra'],
  },
  {key: 'occupation', label: 'Ocupación'},
  {key: 'civil', label: 'Estado civil', options: ['Soltero/a', 'Casado/a', 'Conviviente civil', 'Separado/a', 'Divorciado/a', 'Viudo/a', 'Otro']},
  {key: 'phone', label: 'Teléfono', type: 'tel'},
  {key: 'address', label: 'Dirección'},
];
export const housing: Field[] = ([
  {key: 'tenure', label: 'Tenencia', options: ['Propia', 'Arrendada', 'Cedida', 'Otra']},
  {key: 'material', label: 'Material', options: ['Ladrillo', 'Adobe', 'Madera', 'Otro']},
  {key: 'rooms', label: 'Número de dormitorios', type: 'number'},
  {key: 'beds', label: 'Número de camas', type: 'number'},
  {key: 'power', label: 'Tipo de luz', options: ['Red eléctrica', 'Panel solar', 'Generador', 'Sin electricidad', 'Otra']},
  {key: 'water', label: 'Distribución de agua', options: ['Red de agua potable', 'Agua potable rural (APR)', 'Pozo o noria', 'Camión aljibe', 'Vertiente', 'Otra']},
  {key: 'sewage', label: 'Eliminación de excretas', options: ['Alcantarillado', 'Fosa séptica', 'Pozo negro', 'Baño seco', 'Otra']},
  {key: 'transport', label: 'Recorrido de transporte'},
] satisfies Field[]).map((field: Field) => ({...field, required: true}));
export const benefits: Field[] = [
  {key: 'restraining', label: 'Orden de alejamiento', options: yesNo},
  {key: 'against', label: '¿De quién?', requiredWhenYes: 'restraining'},
  {key: 'protection', label: 'Programa de protección', options: ['Mejor Niñez', 'PRM', 'Otros', 'Ninguno']},
];
export const student: Field[] = ([...nameRut,
  {key: 'birth', label: 'Fecha de nacimiento', type: 'date', required: true},
  {
    key: 'grade', label: 'Curso', required: true,
    options: ['Prekínder', 'Kínder', ...Array.from({length: 8}, (_, index) => (index + 1) + '° básico')],
  },
  {key: 'nationality', label: 'Nacionalidad', required: true},
  {key: 'indigenous', label: 'Pertenece a un pueblo originario', options: yesNo},
  {key: 'people', label: '¿Cuál?', requiredWhenYes: 'indigenous'},
  {key: 'hasMedical', label: 'Enfermedades o tratamientos', options: yesNo},
  {key: 'medical', label: 'Indica las enfermedades o tratamientos', type: 'textarea', requiredWhenYes: 'hasMedical'},
  {key: 'pie', label: '¿Pertenece al Programa de Integración Escolar (PIE)?', options: yesNo},
  {key: 'hasSupport', label: 'Apoyo psicopedagógico', options: yesNo},
  {key: 'support', label: 'Indica el apoyo psicopedagógico', type: 'textarea', requiredWhenYes: 'hasSupport'},
  {key: 'livesWith', label: 'Vive con', options: ['Padres', 'Uno de ellos', 'Parientes', 'No parientes']},
  {key: 'religion', label: 'Religión', options: ['Católica', 'Evangélica', 'Otra', 'Ninguna']},
] satisfies Field[]).map((field: Field) => ({...field, required: !field.requiredWhenYes}));
export const health: Field[] = ([
  {
    key: 'nutrition', label: 'Estado nutricional',
    options: ['Bajo peso', 'Normal', 'Sobrepeso', 'Obesidad', 'No lo sé'],
  },
  ...[['hearing', 'Problemas al oído'], ['vision', 'Problemas visuales'], ['bones', 'Alteraciones a los huesos']].map(
    ([key, label]) => ({key, label, options: yesNo})),
  {key: 'hasAllergies', label: '¿El estudiante tiene alergias?', options: yesNo},
  {key: 'allergies', label: 'Indica las alergias', type: 'textarea', requiredWhenYes: 'hasAllergies'},
] satisfies Field[]).map((field: Field) => ({...field, required: !field.requiredWhenYes}));
export const meal: Field[] = [
  {key: 'meal', label: 'Participa en el Programa de Alimentación Escolar', options: yesNo, required: true},
];
export const mealCommitments = [
  'Me comprometo a que los estudiantes indicados cumplan las normas del Programa de Alimentación JUNAEB, consuman la alimentación que se les provea y mantengan una disciplina adecuada.',
  'Me comprometo a enviar diariamente una colación que incluya al menos el almuerzo, respetando las normas de alimentación sana y las condiciones sanitarias de JUNAEB. Si no cumplo este compromiso, acepto que mi hijo(a) consuma su alimentación en el comedor.',
];
export const mealUseCommitment = 'Me comprometo a que mi pupilo hará uso del Programa de Alimentación Escolar.';
export const recordsNotice = 'Tomo conocimiento de que los documentos oficiales están disponibles en el sitio web de la escuela.';
export const statuses = ['Pendiente', 'Revisada', 'Matriculada'] as const;
export type Status = typeof statuses[number];
export type Values = Record<string, string>;
export interface Application {
  year: number;
  caregiver: Values;
  family: Values[];
  primaryGuardian?: Values;
  alternateGuardian?: Values;
  housing: Values;
  benefits: Values;
  students: Values[];
  meal: Values;
  acknowledged: boolean;
  mealUseAccepted?: boolean;
}
export interface Enrollment extends Application {
  id: string;
  submissionId: string;
  submittedAt: string;
  enrollmentDate: string;
  status: Status;
}
export type Role = 'admin' | 'staff';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

export function rutCharacters(value: string) {
  return value.toUpperCase().replace(/[^0-9K]/g, '');
}

export function formatRut(value: string) {
  const clean = rutCharacters(value);
  if (clean.length < 2) return clean;
  return clean.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + clean.slice(-1);
}

export const certificateReasons = ['Fines generales', 'Asignación familiar y subsidios', 'Becas y beneficios', 'Transporte escolar'] as const;
export interface CertificateStudent { id: string; name: string; grade: string; year: number; regular: boolean }
