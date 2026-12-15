// ตัวช่วยจัดรูปแบบข้อมูลในหน้า Files (ขนาดไฟล์ วันที่ สัปดาห์ ชื่อคอลัมน์ Excel)

export function formatFileSize(bytes) 
{
    if (bytes < 1024) 
        return `${bytes} B`;
    if (bytes < 1024 * 1024) 
        return `${(bytes / 1024).toFixed(1)} KB`;

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// วันที่แบบสากล (ค.ศ.) dd/mm/yyyy
export function formatDate(value) 
{
    return new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// เวลา 24 ชม. HH:mm
export function formatTime(value)
{
    return new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

// สัปดาห์ตัดยอดของไฟล์ (ปี + สัปดาห์ จากการนำเข้าที่สร้างไฟล์นี้)
// ไฟล์ที่ไม่มีข้อมูลการนำเข้า ใช้สัปดาห์ ISO ของวันที่อัปโหลด
export function weekKey(file)
{
    let year = file.week_year;
    let week = file.week_no;

    if (!year || !week) {
        const d = new Date(file.uploaded_at);
        const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
        year = t.getUTCFullYear();
        week = Math.ceil(((t - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
    }

    return `${year}-W${String(week).padStart(2, "0")}`;
}

// แยกสัปดาห์กับปีเป็นข้อความ (ปีของสัปดาห์ ISO ไม่ใช่ปีของวันที่อัปโหลด ปลายธันวาคมอาจเป็นสัปดาห์ 1 ของปีถัดไป)
export function fileWeek(file)
{
    const [year, week] = weekKey(file).split("-W");
    return { year, week: String(Number(week)) };
}

export function columnLetter(index)
{
    let n = index + 1;
    let result = "";

    while (n > 0) 
    {
        const rem = (n - 1) % 26;
        result = String.fromCharCode(65 + rem) + result;
        n = Math.floor((n - 1) / 26);
    }

    return result;
}
