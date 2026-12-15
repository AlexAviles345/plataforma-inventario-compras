export const USERS_LIST_PATH = '/administration/users';
export const USER_CREATE_PATH = `${USERS_LIST_PATH}/new`;
export const userDetailPath = (userId: string) =>
  `${USERS_LIST_PATH}/${userId}`;
export const userEditPath = (userId: string) =>
  `${USERS_LIST_PATH}/${userId}/edit`;
