// 예약을 기다리지 않고 지금 리포트를 만들어 본다 (동작 확인용)
import { buildReport } from "../src/report.js";

const text = await buildReport();
console.log(text ?? "최근 24시간 질문 기록이 없어 리포트를 생성하지 않았습니다.");
process.exit(0);
