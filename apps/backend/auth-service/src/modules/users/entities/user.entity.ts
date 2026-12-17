import {
  Check,
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { bigintToNumber } from '../../../database/column-transformers';
import { UserSystemEntity } from './user-system.entity';

@Entity({ name: 'users' })
@Unique('uq_users_email', ['email'])
@Check(
  'ck_users_email_normalized',
  'email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254',
)
@Unique('uq_users_employee_number', ['employeeNumber'])
@Check(
  'ck_users_given_names',
  'given_names = btrim(given_names) AND char_length(given_names) BETWEEN 1 AND 100',
)
@Check(
  'ck_users_first_surname',
  'first_surname = btrim(first_surname) AND char_length(first_surname) BETWEEN 1 AND 100',
)
@Check(
  'ck_users_second_surname',
  'second_surname IS NULL OR (second_surname = btrim(second_surname) AND char_length(second_surname) BETWEEN 1 AND 100)',
)
@Check('ck_users_phone', "phone IS NULL OR phone ~ '^\\+?[0-9 ()-]{7,20}$'")
@Check(
  'ck_users_job_title',
  'job_title IS NULL OR (job_title = btrim(job_title) AND char_length(job_title) BETWEEN 1 AND 100)',
)
@Check(
  'ck_users_employee_number',
  "employee_number IS NULL OR employee_number ~ '^[A-Z0-9-]{1,30}$'",
)
@Check('ck_users_version', 'version >= 1')
export class UserEntity {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'pk_users',
  })
  id!: string;

  @Column({ type: 'varchar', length: 254 })
  email!: string;

  /** Nombre(s) de la persona; el nombre completo se arma con los apellidos. */
  @Column({ name: 'given_names', type: 'varchar', length: 100 })
  givenNames!: string;

  @Column({ name: 'first_surname', type: 'varchar', length: 100 })
  firstSurname!: string;

  @Column({
    name: 'second_surname',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  secondSurname!: string | null;

  /** Teléfono o extensión de trabajo. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  phone!: string | null;

  @Column({ name: 'job_title', type: 'varchar', length: 100, nullable: true })
  jobTitle!: string | null;

  /** Único cuando se captura; se guarda en mayúsculas. */
  @Column({
    name: 'employee_number',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  employeeNumber!: string | null;

  /** Hash Argon2id. Excluido de los SELECT por defecto: nunca sale de Auth. */
  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    select: false,
  })
  passwordHash!: string;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  /** Permite entrar a la consola de administración (sesión sin sistema). */
  @Column({ name: 'console_access', type: 'boolean', default: false })
  consoleAccess!: boolean;

  @Column({ type: 'bigint', default: 1, transformer: bigintToNumber })
  version!: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;

  @OneToMany(() => UserSystemEntity, (assignment) => assignment.user)
  assignments?: UserSystemEntity[];
}
