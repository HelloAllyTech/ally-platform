export interface SuperDuperAdmin {
  id: number;
  name: string;
  email: string;
  status: string;
  createdAt: string;
}

export interface GetSuperDuperAdminsResponse {
  data: SuperDuperAdmin[];
  count: number;
}

export interface PromoteSuperDuperAdminBody {
  userId: number;
}
