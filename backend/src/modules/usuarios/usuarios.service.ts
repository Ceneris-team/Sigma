import { Injectable } from "@nestjs/common";

@Injectable()
export class UsuariosService {
  private usuarios = [];

  findAll() {
    return this.usuarios;
  }

  create(data: any) {
    // this.usuarios.push(data);
    return data;
  }
}