import dayjs from "dayjs";
import "dayjs/locale/ar";

dayjs.locale("ar");

export function formatArabicDate(date = new Date()) {
  return dayjs(date).format("dddd، D MMMM YYYY");
}

export default dayjs;