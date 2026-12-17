import {
  Check,
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
} from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';

export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

/** Preferencias de interfaz de la consola; una fila por usuario. */
@Entity({ name: 'console_preferences' })
@Check('ck_console_preferences_theme', "theme IN ('light', 'dark', 'system')")
export class ConsolePreferenceEntity {
  @PrimaryColumn('uuid', {
    name: 'user_id',
    primaryKeyConstraintName: 'pk_console_preferences',
  })
  userId!: string;

  @Column({ type: 'varchar', length: 16, default: 'system' })
  theme!: Theme;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;

  @OneToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_console_preferences_user',
  })
  user?: UserEntity;
}
