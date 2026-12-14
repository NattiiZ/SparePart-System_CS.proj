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

// week_no เป็นสัปดาห์แบบ ISO (ไม่มีปี) หาปีจากวันที่อัปโหลด ต้นม.ค./ปลายธ.ค. อาจเป็นสัปดาห์ของปีข้างเคียง
export function weekKey(file)
{
    const d = new Date(file.uploaded_at);
    let year = d.getFullYear();

    if (file.week_no >= 52 && d.getMonth() === 0) year -= 1;
    if (file.week_no === 1 && d.getMonth() === 11) year += 1;

    return `${year}-W${String(file.week_no).padStart(2, "0")}`;
}

export function weekLabel(key)
{
    const [year, week] = key.split("-W");
    return `${Number(week)} / ${year}`;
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
