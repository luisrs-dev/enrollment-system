export interface Field {
  key: string;
  label: string;
  type?: 'date' | 'number' | 'tel' | 'textarea';
  options?: string[];
  required?: boolean;
}
const yesNo = ['Sí', 'No'];
const nameRut: Field[] = [
  {key: 'name', label: 'Nombres y apellidos', required: true},
  {key: 'rut', label: 'RUT', required: true},
];
export const caregiver: Field[] = [...nameRut,
  {key: 'address', label: 'Domicilio', required: true},
  {key: 'phone', label: 'Teléfono', type: 'tel', required: true},
];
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
  {key: 'address', label: 'Domicilio'},
  {key: 'income', label: 'Ingreso mensual', type: 'number'},
];
export const housing: Field[] = [
  {key: 'tenure', label: 'Tenencia', options: ['Propia', 'Arrendada', 'Cedida', 'Otra']},
  {key: 'material', label: 'Material', options: ['Ladrillo', 'Adobe', 'Madera', 'Otro']},
  {key: 'rooms', label: 'Número de dormitorios', type: 'number'},
  {key: 'beds', label: 'Número de camas', type: 'number'},
  {key: 'power', label: 'Tipo de luz'},
  {key: 'water', label: 'Distribución de agua'},
  {key: 'sewage', label: 'Eliminación de excretas'},
  {key: 'transport', label: 'Recorrido de transporte'},
];
export const benefits: Field[] = [
  {key: 'solidario', label: 'Programa Chile Solidario', options: yesNo},
  {key: 'subsidy', label: 'Subsidio familiar', options: yesNo},
  {key: 'restraining', label: 'Orden de alejamiento', options: yesNo},
  {key: 'against', label: '¿De quién?'},
  {key: 'sename', label: 'Programa de Sename', options: yesNo},
];
export const student: Field[] = [...nameRut,
  {key: 'birth', label: 'Fecha de nacimiento', type: 'date', required: true},
  {key: 'grade', label: 'Curso', required: true},
  {key: 'nationality', label: 'Nacionalidad', required: true},
  {key: 'indigenous', label: 'Pertenece a un pueblo originario', options: yesNo},
  {key: 'people', label: '¿Cuál?'},
  {key: 'medical', label: 'Enfermedades o tratamientos', type: 'textarea'},
  {key: 'support', label: 'Apoyo psicopedagógico', type: 'textarea'},
  {key: 'livesWith', label: 'Vive con', options: ['Padres', 'Uno de ellos', 'Parientes', 'No parientes']},
  {key: 'religion', label: 'Religión', options: ['Católica', 'Evangélica', 'Otra', 'Ninguna']},
];
export const health: Field[] = [
  {key: 'nutrition', label: 'Estado nutricional'},
  ...[['hearing', 'Problemas al oído'], ['vision', 'Problemas visuales'], ['bones', 'Alteraciones a los huesos']].map(
    ([key, label]) => ({key, label, options: yesNo})),
  {key: 'allergies', label: 'Tipos de alergias'},
  {key: 'covid', label: 'Vacunación contra COVID-19', options: ['Sí (dosis sin especificar)', '1 dosis', '2 dosis', 'No']},
];
export const meal: Field[] = [
  {key: 'meal', label: 'Participa en el Programa de Alimentación Escolar', options: yesNo, required: true},
];
export const mealCommitments = [
  'Me comprometo a que los estudiantes indicados cumplan las normas del Programa de Alimentación JUNAEB, consuman la alimentación que se les provea, respeten los protocolos COVID-19 y mantengan una disciplina adecuada.',
  'Me comprometo a enviar diariamente una colación que incluya al menos el almuerzo, respetando las normas de alimentación sana y las condiciones sanitarias de JUNAEB. Si no cumplo este compromiso, acepto que mi hijo(a) consuma su alimentación en el comedor.',
];
export const recordsNotice = 'Tomo conocimiento de que los documentos oficiales están disponibles en el sitio web de la escuela.';
export const statuses = ['Pendiente', 'Revisada', 'Matriculada'] as const;
export type Status = typeof statuses[number];
export type Values = Record<string, string>;
export interface Application {
  year: number;
  caregiver: Values;
  family: Values[];
  housing: Values;
  benefits: Values;
  students: Values[];
  meal: Values;
  acknowledged: boolean;
}
export interface Enrollment extends Application {
  id: string;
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
