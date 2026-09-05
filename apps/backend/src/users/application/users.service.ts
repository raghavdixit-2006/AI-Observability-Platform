import { Inject, Injectable } from '@nestjs/common';
import type { CreateUserData, User } from '../domain/user.entity';
import {
  USER_REPOSITORY,
  type UserRepository,
} from '../domain/user.repository.port';

@Injectable()
export class UsersService {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepository,
  ) {}

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findById(id);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findByEmail(email);
  }

  async create(data: CreateUserData): Promise<User> {
    return this.userRepository.create(data);
  }

  async incrementTokenVersion(userId: string): Promise<void> {
    await this.userRepository.incrementTokenVersion(userId);
  }
}
