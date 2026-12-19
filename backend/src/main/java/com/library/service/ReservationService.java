package com.library.service;

import com.library.dto.ReservationDto;
import com.library.entity.Book;
import com.library.entity.Member;
import com.library.entity.Member.MemberStatus;
import com.library.entity.Reservation;
import com.library.entity.Reservation.ReservationStatus;
import com.library.repository.BookRepository;
import com.library.repository.MemberRepository;
import com.library.repository.ReservationRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class ReservationService {

    private final ReservationRepository reservationRepository;
    private final BookRepository bookRepository;
    private final MemberRepository memberRepository;

    public ReservationService(ReservationRepository reservationRepository,
                              BookRepository bookRepository,
                              MemberRepository memberRepository) {
        this.reservationRepository = reservationRepository;
        this.bookRepository = bookRepository;
        this.memberRepository = memberRepository;
    }

    @Transactional(readOnly = true)
    public List<ReservationDto> getAll(ReservationStatus status, Long bookId, Long memberId) {
        List<Reservation> reservations;
        if (status != null) {
            reservations = reservationRepository.findByReservationStatus(status);
        } else if (bookId != null) {
            reservations = reservationRepository.findByBookBookId(bookId);
        } else if (memberId != null) {
            reservations = reservationRepository.findByMemberMemberId(memberId);
        } else {
            reservations = reservationRepository.findAll();
        }
        return reservations.stream()
                .filter(r -> bookId == null || r.getBook().getBookId().equals(bookId))
                .filter(r -> memberId == null || r.getMember().getMemberId().equals(memberId))
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public ReservationDto getById(Long id) {
        return toDto(findReservationOrThrow(id));
    }

    @Transactional
    public ReservationDto create(ReservationDto dto) {
        if (dto.getExpiryDate().isBefore(dto.getReservationDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "expiryDate cannot be before reservationDate.");
        }

        Book book = bookRepository.findById(dto.getBookId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Book not found: " + dto.getBookId()));

        Member member = memberRepository.findById(dto.getMemberId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found: " + dto.getMemberId()));

        if (member.getMemberStatus() != MemberStatus.ACTIVE) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Member is not ACTIVE: " + member.getMembershipNumber());
        }

        if (reservationRepository.existsByBookBookIdAndMemberMemberIdAndReservationStatus(
                book.getBookId(), member.getMemberId(), ReservationStatus.ACTIVE)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Member already has an active reservation for this book.");
        }

        Reservation reservation = new Reservation();
        reservation.setBook(book);
        reservation.setMember(member);
        reservation.setReservationDate(dto.getReservationDate());
        reservation.setExpiryDate(dto.getExpiryDate());
        reservation.setReservationStatus(
                dto.getReservationStatus() != null ? dto.getReservationStatus() : ReservationStatus.ACTIVE);

        return toDto(reservationRepository.save(reservation));
    }

    @Transactional
    public ReservationDto update(Long id, ReservationDto dto) {
        if (dto.getExpiryDate().isBefore(dto.getReservationDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "expiryDate cannot be before reservationDate.");
        }

        Reservation existing = findReservationOrThrow(id);
        existing.setReservationDate(dto.getReservationDate());
        existing.setExpiryDate(dto.getExpiryDate());
        if (dto.getReservationStatus() != null) {
            existing.setReservationStatus(dto.getReservationStatus());
        }

        return toDto(reservationRepository.save(existing));
    }

    @Transactional
    public void delete(Long id) {
        Reservation existing = findReservationOrThrow(id);
        reservationRepository.delete(existing);
    }

    private Reservation findReservationOrThrow(Long id) {
        return reservationRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Reservation not found: " + id));
    }

    private ReservationDto toDto(Reservation reservation) {
        ReservationDto dto = new ReservationDto();
        dto.setReservationId(reservation.getReservationId());
        dto.setBookId(reservation.getBook().getBookId());
        dto.setMemberId(reservation.getMember().getMemberId());
        dto.setReservationDate(reservation.getReservationDate());
        dto.setExpiryDate(reservation.getExpiryDate());
        dto.setReservationStatus(reservation.getReservationStatus());
        return dto;
    }
}
