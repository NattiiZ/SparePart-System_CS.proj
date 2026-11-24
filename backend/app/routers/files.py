
from datetime import date, datetime, time
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from openpyxl import load_workbook

from app.database.connection import get_db
from app.models.uploaded_file import UploadedFile
from app.schemas.uploaded_file import UploadedFileResponse
from app.services.file_service import (save_excel_file, get_stored_file, remove_stored_file)


router = APIRouter(
    prefix="/files",
    tags=["Files"]
)


def json_safe(value):
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()

    return value


# 1. UPLOAD FILE
@router.post("/upload", response_model=UploadedFileResponse)
async def upload_file(
    file: UploadFile,
    db: Session = Depends(get_db)
):
    try:
        file_data = await save_excel_file(file)

        new_file = UploadedFile(**file_data)

        db.add(new_file)
        db.commit()
        db.refresh(new_file)

        return new_file

    except ValueError as error:
        db.rollback()
        raise HTTPException(400, str(error))

    except Exception:
        db.rollback()
        raise HTTPException(500, "Unable to upload file")


# 2. GET ALL FILES
@router.get("/", response_model=list[UploadedFileResponse])
def get_files(db: Session = Depends(get_db)):
    return (
        db.query(UploadedFile)
        .order_by(UploadedFile.uploaded_at.desc())
        .all()
    )


# 3. GET FILE DETAIL
@router.get("/{file_id}", response_model=UploadedFileResponse)
def get_file_detail(
    file_id: int,
    db: Session = Depends(get_db)
):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    return file


# 4. DOWNLOAD FILE
@router.get("/{file_id}/download")
def download_file(
    file_id: int,
    db: Session = Depends(get_db)
):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    try:
        path = get_stored_file(file.stored_filename)
    except FileNotFoundError:
        raise HTTPException(404, "Stored file not found")

    return FileResponse(
        path=path,
        filename=file.original_filename,
        media_type=(
            "application/vnd.openxmlformats-officedocument."
            "spreadsheetml.sheet"
        )
    )


# 5. PREVIEW EXCEL DATA
@router.get("/{file_id}/preview")
def preview_file(
    file_id: int,
    sheet: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db)
):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    try:
        path = get_stored_file(file.stored_filename)

        workbook = load_workbook(
            path,
            read_only=True,
            data_only=True
        )

        try:
            sheet_names = workbook.sheetnames

            if not sheet_names:
                raise HTTPException(400, "Excel has no worksheets")

            sheet_name = sheet or sheet_names[0]

            if sheet_name not in sheet_names:
                raise HTTPException(404, "Worksheet not found")

            worksheet = workbook[sheet_name]
            rows_iterator = worksheet.iter_rows(values_only=True)

            header_row = next(rows_iterator, None)

            if not header_row:
                return {
                    "file_id": file.id,
                    "filename": file.original_filename,
                    "sheets": sheet_names,
                    "active_sheet": sheet_name,
                    "columns": [],
                    "rows": [],
                    "total_rows": 0
                }

            columns = []
            for index, value in enumerate(header_row):
                column_name = str(value).strip() if value is not None else ""
                columns.append(column_name or f"column_{index + 1}")

            # ป้องกันชื่อคอลัมน์ซ้ำ
            seen = {}
            unique_columns = []

            for column in columns:
                seen[column] = seen.get(column, 0) + 1
                if seen[column] > 1:
                    column = f"{column}_{seen[column]}"
                unique_columns.append(column)

            preview_rows = []

            for row in rows_iterator:
                if len(preview_rows) >= limit:
                    break

                values = list(row)

                if not any(value is not None for value in values):
                    continue

                item = {}

                for index, column in enumerate(unique_columns):
                    value = values[index] if index < len(values) else None
                    item[column] = json_safe(value)

                preview_rows.append(item)

            return {
                "file_id": file.id,
                "filename": file.original_filename,
                "sheets": sheet_names,
                "active_sheet": sheet_name,
                "columns": unique_columns,
                "rows": preview_rows,
                "total_rows": max(worksheet.max_row - 1, 0),
                "preview_limit": limit
            }

        finally:
            workbook.close()

    except FileNotFoundError:
        raise HTTPException(404, "Stored file not found")

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(400, "Unable to read Excel file")


# 6. DELETE FILE
@router.delete("/{file_id}")
def delete_file(
    file_id: int,
    db: Session = Depends(get_db)
):
    file = db.query(UploadedFile).filter(
        UploadedFile.id == file_id
    ).first()

    if not file:
        raise HTTPException(404, "File not found")

    try:
        remove_stored_file(file.stored_filename)

        db.delete(file)
        db.commit()

        return {
            "message": "File deleted successfully",
            "file_id": file_id
        }

    except Exception:
        db.rollback()
        raise HTTPException(500, "Unable to delete file")
